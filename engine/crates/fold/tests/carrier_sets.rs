mod common;

use std::collections::BTreeSet;

use common::{fixture_document, inputs, launch_block, no_outlines, read_batch};
use engine_fold::deltas::{Carrier, CarrierRole, CarrierSetKey, Deltas};
use engine_fold::fold;
use engine_fold::identity::{CellIdentity, Rat};
use engine_fold::inputs::{BlockAccess, BlockField, BlockMode, BlockRole, FoldInputs, ReadingBlock};
use engine_fold::memory::{Direction, MemoryDigest};
use serde_json::{Value, json};

const FIXTURE: &str = "shizuku-and-modem-log.json";
const B3_SERVING: i64 = 2_834_945;
const B40_AGGREGATED: i64 = 2_834_947;

fn lte_cell(cell_key: i64) -> CellIdentity {
    CellIdentity { plmn: "26003".to_owned(), rat: Rat::Lte, cell_key }
}

fn b40_and_n78() -> Vec<Carrier> {
    vec![
        Carrier { role: CarrierRole::Aggregated, rat: Rat::Lte, channel: 38_950, pci: 130 },
        Carrier { role: CarrierRole::NrSecondary, rat: Rat::Nr, channel: 636_666, pci: 512 },
    ]
}

fn fold_with(document: &Value, change: impl FnOnce(&mut FoldInputs)) -> Deltas {
    let outlines = no_outlines();
    let mut inputs = inputs(&outlines);
    change(&mut inputs);
    fold(&read_batch(document), &inputs).deltas
}

fn fold_document(document: &Value) -> Deltas {
    fold_with(document, |_| {})
}

fn with_a_second_reading(change: impl FnOnce(&mut Value)) -> Value {
    let mut document = fixture_document(FIXTURE);
    let mut again = document["snapshots"][0].clone();
    again["elapsedRealtimeMillis"] = json!(812_346_020);
    change(&mut again);
    document["snapshots"].as_array_mut().expect("snapshots are a list").push(again);
    document
}

fn with_secondary_cell(change: impl FnOnce(&mut serde_json::Map<String, Value>)) -> Value {
    let mut document = fixture_document(FIXTURE);
    change(document["snapshots"][0]["measurements"][1].as_object_mut().expect("a measurement is an object"));
    document
}

fn with_provenance(provenance: Value) -> Deltas {
    fold_document(&with_secondary_cell(|secondary| secondary.extend(provenance.as_object().expect("provenance is an object").clone())))
}

fn sample_counts(deltas: &Deltas) -> Vec<i64> {
    deltas.carrier_sets.values().map(|row| row.sample_count).collect()
}

fn digest_of(uploads: &[&Deltas]) -> MemoryDigest {
    let mut digest = MemoryDigest::default();
    for deltas in uploads {
        digest.apply(deltas, Direction::Add);
    }
    digest
}

#[test]
fn a_serving_cell_with_an_aggregated_carrier_and_an_nr_leg_makes_one_set() {
    let deltas = fold_document(&fixture_document(FIXTURE));

    let sets: Vec<_> = deltas.carrier_sets.iter().collect();
    let [(key, row)] = sets[..] else {
        panic!("one set, not {}", sets.len());
    };
    assert_eq!(key, &CarrierSetKey { anchor: lte_cell(B3_SERVING), members: b40_and_n78(), held: false });
    assert_eq!(key.members_key(), "aggregated:lte:38950:130,nrSecondary:nr:636666:512");
    assert_eq!(row.identities, [Some(lte_cell(B40_AGGREGATED)), None]);
    assert_eq!(row.sample_count, 1);
    assert_ne!(row.contributor_bits, 0, "a set counts its person");
}

#[test]
fn the_same_carriers_listed_in_another_order_add_to_one_row() {
    let document = with_a_second_reading(|again| again["measurements"].as_array_mut().expect("measurements are a list").reverse());

    assert_eq!(sample_counts(&fold_document(&document)), [2]);
}

#[test]
fn a_secondary_cell_without_a_level_keeps_its_identity_in_the_same_row() {
    let document = with_a_second_reading(|again| {
        let secondary = again["measurements"][1].as_object_mut().expect("a measurement is an object");
        secondary.retain(|field, _| matches!(field.as_str(), "cell" | "role" | "connectionStatus"));
    });
    let deltas = fold_document(&document);

    assert_eq!(sample_counts(&deltas), [2]);
    let identities: Vec<_> = deltas.carrier_sets.values().map(|row| &row.identities).collect();
    assert_eq!(identities, [&vec![Some(lte_cell(B40_AGGREGATED)), None]]);
}

#[test]
fn an_nr_leg_without_a_level_still_counts_in_its_set() {
    let mut document = fixture_document(FIXTURE);
    let leg = document["snapshots"][0]["measurements"][2].as_object_mut().expect("a measurement is an object");
    leg.retain(|field, _| matches!(field.as_str(), "cell" | "role"));
    let deltas = fold_document(&document);

    assert!(deltas.nsa_links.is_empty(), "a leg without a level is not linked");
    let members: Vec<&Vec<Carrier>> = deltas.carrier_sets.keys().map(|key| &key.members).collect();
    assert_eq!(members, [&b40_and_n78()]);
}

#[test]
fn a_serving_cell_with_only_a_timing_advance_anchors_its_set() {
    let mut document = fixture_document(FIXTURE);
    let measurements = document["snapshots"][0]["measurements"].as_array_mut().expect("measurements are a list");
    measurements.truncate(2);
    measurements[0]
        .as_object_mut()
        .expect("a measurement is an object")
        .retain(|field, _| matches!(field.as_str(), "cell" | "role" | "timingAdvance"));
    let deltas = fold_document(&document);

    let sets: Vec<_> = deltas.carrier_sets.iter().collect();
    let [(key, row)] = sets[..] else {
        panic!("one set, not {}", sets.len());
    };
    assert_eq!(key, &CarrierSetKey { anchor: lte_cell(B3_SERVING), members: b40_and_n78()[..1].to_vec(), held: false });
    assert_eq!(row.identities, [Some(lte_cell(B40_AGGREGATED))]);
    assert!(deltas.cell_contributors.keys().any(|contributor| contributor.cell == lte_cell(B3_SERVING)), "the fold records the anchor");
}

#[test]
fn a_guessed_secondary_cell_gives_no_set() {
    let deltas = with_provenance(json!({ "derived": ["role", "connectionStatus"] }));

    assert!(deltas.carrier_sets.is_empty());
    assert!(!deltas.nsa_links.is_empty(), "the rest of the reading still folds");
}

#[test]
fn a_role_a_quirk_rule_changed_gives_no_set() {
    let deltas = with_provenance(json!({ "corrected": { "role": "pixel7ProNeighboursAsSecondary" } }));

    assert!(deltas.carrier_sets.is_empty());
}

#[test]
fn a_carrier_a_blocked_rule_dropped_gives_no_set() {
    let rule = "samsungSecondaryStatus";
    let document = with_secondary_cell(|secondary| {
        secondary.insert("corrected".to_owned(), json!({ "connectionStatus": rule }));
    });
    let deltas = fold_with(&document, |inputs| inputs.blocked_quirk_rules = BTreeSet::from([rule.to_owned()]));

    assert!(deltas.carrier_sets.is_empty());
    assert!(!deltas.nsa_links.is_empty(), "the rest of the reading still folds");
}

#[test]
fn a_carrier_whose_channel_a_block_drops_gives_no_set() {
    let block = ReadingBlock {
        id: 2,
        reader_version: None,
        rats: Some(vec![Rat::Lte]),
        roles: Some(vec![BlockRole::Serving]),
        fields: Some(vec![BlockField::Channel]),
        mode: BlockMode::Drop,
        access: BlockAccess::Both,
    };
    let deltas = fold_with(&fixture_document(FIXTURE), |inputs| inputs.reading_blocks = vec![block]);

    assert!(deltas.carrier_sets.is_empty());
    assert!(!deltas.nsa_links.is_empty(), "the serving cell still anchors its NR leg");
}

#[test]
fn a_held_channel_or_pci_holds_the_set() {
    let deltas = fold_with(&fixture_document(FIXTURE), |inputs| inputs.reading_blocks = vec![launch_block()]);

    let held: Vec<bool> = deltas.carrier_sets.keys().map(|key| key.held).collect();
    assert_eq!(held, [true]);
}

#[test]
fn the_smallest_identity_named_for_a_carrier_wins_in_any_order() {
    let named_b40 = fold_document(&fixture_document(FIXTURE));
    let mut document = fixture_document(FIXTURE);
    document["cells"][1]["eci"] = json!(B40_AGGREGATED - 1);
    let named_lower = fold_document(&document);

    let mut digest = digest_of(&[&named_b40, &named_lower]);
    assert_eq!(digest, digest_of(&[&named_lower, &named_b40]));
    let identities = |digest: &MemoryDigest| digest.tables.carrier_sets.values().map(|row| row.identities.clone()).collect::<Vec<_>>();
    assert_eq!(identities(&digest), [vec![Some(lte_cell(B40_AGGREGATED - 1)), None]]);

    digest.apply(&named_lower, Direction::Subtract);
    assert_eq!(identities(&digest), [vec![Some(lte_cell(B40_AGGREGATED - 1)), None]], "a subtraction leaves the identity");
}

#[test]
fn a_withdrawal_takes_back_its_samples() {
    let once = fold_document(&fixture_document(FIXTURE));
    let twice = fold_document(&with_a_second_reading(|_| {}));
    let mut digest = digest_of(&[&once, &twice]);
    assert_eq!(sample_counts(&digest.tables), [3]);

    digest.apply(&once, Direction::Subtract);
    assert_eq!(sample_counts(&digest.tables), [2]);
    digest.apply(&twice, Direction::Subtract);
    assert!(digest.tables.carrier_sets.is_empty());
}
