mod common;

use common::{Leg, drive_document, inputs, no_outlines, read_batch};
use engine_fold::fold;
use engine_fold::report::{DropReason, FoldReport};
use engine_geo::outlines::{CountryOutline, CountryOutlines};
use serde_json::json;

const AROUND_THE_DRIVE: &str = r#"{"type":"MultiPolygon","coordinates":[[[[20.0,51.0],[22.0,51.0],[22.0,53.0],[20.0,53.0],[20.0,51.0]]]]}"#;
const EIGHT_KILOMETERS_WEST: &str = r#"{"type":"MultiPolygon","coordinates":[[[[20.0,51.0],[20.88,51.0],[20.88,53.0],[20.0,53.0],[20.0,51.0]]]]}"#;
const FIFTEEN_KILOMETERS_WEST: &str = r#"{"type":"MultiPolygon","coordinates":[[[[20.0,51.0],[20.78,51.0],[20.78,53.0],[20.0,53.0],[20.0,51.0]]]]}"#;

fn poland(geojson: &str) -> CountryOutlines {
    CountryOutlines::new(vec![CountryOutline::from_geojson("PL", geojson).expect("the outline parses")])
}

fn one_reading(fold_version: i16, plmn: &str, outlines: &CountryOutlines) -> FoldReport {
    let mut document = drive_document("01a12096-8da0-7c1d-9b2e-5f6a7b8c9e06", &[Leg { seconds: 1, meters_per_second: 10.0 }], None, (None, None));
    document["cells"][0]["plmn"] = plmn.into();
    let mut inputs = inputs(outlines);
    inputs.fold_version = fold_version;
    fold(&read_batch(&document), &inputs).report
}

fn is_dropped(report: &FoldReport) -> bool {
    report.kept_samples() == 0 && report.drops.get(&DropReason::ClosedCountry) == Some(&1)
}

#[test]
fn a_reading_outside_every_added_country_is_dropped() {
    assert!(is_dropped(&one_reading(4, "26006", &poland(FIFTEEN_KILOMETERS_WEST))));
    assert_eq!(one_reading(4, "26006", &poland(EIGHT_KILOMETERS_WEST)).kept_samples(), 1, "a bay or a ferry route lies outside the outline");
    assert_eq!(one_reading(4, "26006", &poland(AROUND_THE_DRIVE)).kept_samples(), 1);
}

#[test]
fn a_network_of_a_country_not_added_is_dropped_inside_an_added_one() {
    assert!(is_dropped(&one_reading(4, "26201", &poland(AROUND_THE_DRIVE))));
    assert_eq!(one_reading(4, "00101", &poland(AROUND_THE_DRIVE)).kept_samples(), 1, "a network of no known country is not judged");
}

#[test]
fn a_neighbour_known_only_by_its_channel_is_judged_by_the_network_the_sim_is_registered_on() {
    let neighbour_while_registered_on = |plmn: &str| {
        let mut document = drive_document("01a12096-8da0-7c1d-9b2e-5f6a7b8c9e06", &[Leg { seconds: 1, meters_per_second: 10.0 }], None, (None, None));
        document["cells"] = json!([{ "rat": "lte", "earfcn": 1_300, "pci": 302 }]);
        document["snapshots"][0]["measurements"] = json!([{ "cell": 0, "role": "neighbour", "rsrpDbm": -101 }]);
        document["snapshots"][0]["registeredPlmn"] = plmn.into();
        fold(&read_batch(&document), &inputs(&poland(AROUND_THE_DRIVE))).report
    };

    assert!(is_dropped(&neighbour_while_registered_on("26201")));
    assert_eq!(neighbour_while_registered_on("26006").kept_samples(), 1);
}

#[test]
fn nothing_is_dropped_before_any_outline_is_built() {
    assert_eq!(one_reading(4, "26201", &no_outlines()).kept_samples(), 1);
}

#[test]
fn version_three_still_keeps_both() {
    assert_eq!(one_reading(3, "26006", &poland(FIFTEEN_KILOMETERS_WEST)).kept_samples(), 1);
    assert_eq!(one_reading(3, "26201", &poland(AROUND_THE_DRIVE)).kept_samples(), 1);
}
