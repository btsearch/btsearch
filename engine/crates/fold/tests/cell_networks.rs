mod common;

use common::{Leg, drive_document, inputs, no_outlines, read_batch};
use engine_fold::fold;
use serde_json::{Value, json};

fn counted_networks(fold_version: i16, cell: Value) -> Vec<String> {
    let mut document = drive_document("01a12096-8da0-7c1d-9b2e-5f6a7b8c9e05", &[Leg { seconds: 1, meters_per_second: 10.0 }], None, (None, None));
    for (field, value) in cell.as_object().expect("the cell's fields") {
        document["cells"][0][field] = value.clone();
    }
    let outlines = no_outlines();
    let mut inputs = inputs(&outlines);
    inputs.fold_version = fold_version;
    fold(&read_batch(&document), &inputs).deltas.cell_networks.keys().map(|key| key.plmn.clone()).collect()
}

#[test]
fn a_list_read_without_the_reserved_flags_names_only_the_own_network() {
    let cell = json!({ "additionalPlmns": ["26003", "26042"] });

    assert_eq!(counted_networks(3, cell), ["26006"]);
}

#[test]
fn a_network_the_cell_is_reserved_for_is_never_counted() {
    let cell = json!({ "additionalPlmns": ["26003", "26042"], "reservedForOperatorUsePlmns": ["26042"] });

    assert_eq!(counted_networks(3, cell), ["26003", "26006"]);
}

#[test]
fn version_two_still_takes_every_listed_network() {
    let with_a_reserved_network = json!({ "additionalPlmns": ["26003", "26042"], "reservedForOperatorUsePlmns": ["26042"] });

    assert_eq!(counted_networks(2, json!({ "additionalPlmns": ["26003"] })), ["26003", "26006"]);
    assert_eq!(counted_networks(2, with_a_reserved_network), ["26003", "26006", "26042"]);
}
