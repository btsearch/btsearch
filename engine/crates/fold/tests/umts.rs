mod common;

use common::{fixture_document, inputs, no_outlines, read_batch};
use engine_fold::inputs::FOLD_VERSION;
use engine_fold::report::DropReason;
use engine_fold::{Fold, fold};

fn folded_at(rscp_dbm: i64, source: &str, fold_version: i16) -> Fold {
    let mut document = fixture_document("umts.json");
    document["readers"][0]["source"] = source.into();
    for measurement in document["snapshots"][0]["measurements"].as_array_mut().expect("the measurements") {
        measurement["rscpDbm"] = rscp_dbm.into();
    }
    let outlines = no_outlines();
    let mut inputs = inputs(&outlines);
    inputs.fold_version = fold_version;
    fold(&read_batch(&document), &inputs)
}

fn levels_dbm(folded: &Fold) -> Vec<i64> {
    let cells = folded.deltas.cell_bins.values().map(|bin| bin.level_wsum / bin.weight_milli / 100);
    let neighbours = folded.deltas.neighbour_bins.values().map(|bin| bin.level_wsum / bin.weight_milli / 100);
    cells.chain(neighbours).collect()
}

#[test]
fn the_top_of_androids_umts_scale_is_no_level() {
    let unmeasured = folded_at(-24, "api", FOLD_VERSION);
    assert!(levels_dbm(&unmeasured).is_empty());
    assert_eq!(unmeasured.report.drops.get(&DropReason::NoLevel), Some(&2), "the serving cell and the neighbour");
    assert_eq!(levels_dbm(&folded_at(-25, "api", FOLD_VERSION)), [-25, -25]);
}

#[test]
fn a_modem_may_measure_the_top_of_the_umts_scale() {
    assert_eq!(levels_dbm(&folded_at(-24, "modemLog", FOLD_VERSION)), [-24, -24]);
}

#[test]
fn an_upload_folded_before_version_6_is_withdrawn_with_the_top_of_the_umts_scale() {
    assert_eq!(levels_dbm(&folded_at(-24, "api", 5)), [-24, -24]);
}
