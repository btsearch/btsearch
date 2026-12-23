use std::collections::{BTreeMap, BTreeSet};

use tokio_postgres::GenericClient;

use crate::StoreError;
use crate::sites::inputs::load_current_codes;

#[derive(Debug, Default)]
pub(crate) struct Carriers {
    pcis: BTreeSet<i32>,
    channels: BTreeSet<(String, i32)>,
}

impl Carriers {
    pub fn may_share_a_mast_with(&self, other: &Self) -> bool {
        let are_channels_known = !self.channels.is_empty() && !other.channels.is_empty();
        are_channels_known && self.channels.is_disjoint(&other.channels) && !self.pcis.is_disjoint(&other.pcis)
    }
}

pub(crate) async fn load_carriers(client: &impl GenericClient, site_ids: &BTreeSet<i32>) -> Result<BTreeMap<i32, Carriers>, StoreError> {
    if site_ids.is_empty() {
        return Ok(BTreeMap::new());
    }
    let site_ids: Vec<i32> = site_ids.iter().copied().collect();
    let rows = client
        .query(
            "SELECT observed_site_id, id, rat::text FROM observations.observed_cells WHERE observed_site_id = ANY($1) AND rat IN ('LTE', 'NR')",
            &[&site_ids],
        )
        .await?;
    let cell_ids: Vec<i32> = rows.iter().map(|row| row.get(1)).collect();
    let codes = load_current_codes(client, &cell_ids).await?;
    let mut carriers: BTreeMap<i32, Carriers> = BTreeMap::new();
    for row in &rows {
        let Some(codes) = codes.get(&row.get::<_, i32>(1)) else {
            continue;
        };
        let site = carriers.entry(row.get(0)).or_default();
        site.pcis.extend(codes.pci);
        site.channels.extend(codes.channel.map(|channel| (row.get(2), channel)));
    }
    Ok(carriers)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn carriers(rat: &str, channels: &[i32], pcis: &[i32]) -> Carriers {
        Carriers { pcis: pcis.iter().copied().collect(), channels: channels.iter().map(|&channel| (rat.to_owned(), channel)).collect() }
    }

    #[test]
    fn a_node_that_adds_a_band_under_the_same_pcis_may_share_the_mast() {
        let main = carriers("LTE", &[1_875, 6_275], &[168, 169, 170]);
        assert!(main.may_share_a_mast_with(&carriers("LTE", &[3_476], &[168])));
        assert!(main.may_share_a_mast_with(&carriers("NR", &[1_875], &[168])), "an NR channel number is not an LTE one");
    }

    #[test]
    fn nodes_with_other_pcis_or_on_the_same_channel_stand_apart() {
        let l900 = carriers("LTE", &[3_476], &[168]);
        assert!(!l900.may_share_a_mast_with(&carriers("LTE", &[1_875], &[28, 29])));
        assert!(!l900.may_share_a_mast_with(&carriers("LTE", &[3_476, 1_875], &[168])));
        assert!(!l900.may_share_a_mast_with(&carriers("LTE", &[1_875], &[])), "a node without a PCI tells nothing");
        assert!(!l900.may_share_a_mast_with(&carriers("LTE", &[], &[168])), "nor does one without a channel");
    }
}
