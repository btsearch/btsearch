mod common;

use std::collections::BTreeMap;

use common::{fixture, inputs, no_outlines};
use engine_fold::deltas::ValueKind;
use engine_fold::fold;
use engine_fold::inputs::{BlockAccess, BlockField, BlockMode, ReadingBlock};

const API_AGGREGATED: i64 = 2_834_947;
const MODEM_LOG_NEIGHBOUR: i64 = 2_899_201;

fn held_pcis(access: BlockAccess) -> BTreeMap<i64, bool> {
    let outlines = no_outlines();
    let mut inputs = inputs(&outlines);
    inputs.reading_blocks = vec![ReadingBlock {
        id: 4,
        reader_version: None,
        rats: None,
        roles: None,
        fields: Some(vec![BlockField::Pci]),
        mode: BlockMode::Corroborate,
        access,
    }];
    let folded = fold(&fixture("shizuku-and-modem-log.json"), &inputs);
    folded
        .deltas
        .cell_values
        .keys()
        .filter(|key| key.field == ValueKind::Pci && [API_AGGREGATED, MODEM_LOG_NEIGHBOUR].contains(&key.cell.cell_key))
        .map(|key| (key.cell.cell_key, key.held))
        .collect()
}

#[test]
fn a_block_for_non_root_readers_holds_an_api_reading_and_not_a_modem_log_one() {
    assert_eq!(held_pcis(BlockAccess::NonRoot), BTreeMap::from([(API_AGGREGATED, true), (MODEM_LOG_NEIGHBOUR, false)]));
}

#[test]
fn a_block_for_root_readers_holds_a_modem_log_reading_and_not_an_api_one() {
    assert_eq!(held_pcis(BlockAccess::Root), BTreeMap::from([(API_AGGREGATED, false), (MODEM_LOG_NEIGHBOUR, true)]));
}

#[test]
fn a_block_for_both_holds_every_reading() {
    assert_eq!(held_pcis(BlockAccess::Both), BTreeMap::from([(API_AGGREGATED, true), (MODEM_LOG_NEIGHBOUR, true)]));
}
