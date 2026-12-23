use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use engine_estimate::Estimate;
use engine_geo::plane::distance_meters;
use tokio_postgres::{Client, GenericClient};

use crate::StoreError;
use crate::calibrated::Calibrated;
use crate::nightly::ground_truth::GroundTruth;
use crate::sites::grouping::load_facts;
use crate::sites::inputs::load_inputs;
use crate::sites::placing::Rules;
use crate::sites::snapping::{Candidate, Nearby, Shown, SnapRow, Target, candidates_for, load_nearby, snap_rows};
use crate::sites::{SiteInput, in_parallel, own_estimate};

pub(crate) const BATCH: usize = 64;
const RIGHT_WITHIN_M: f64 = 50.0;

pub(crate) struct Scored<'a> {
    pub input: &'a SiteInput,
    pub estimate: &'a Estimate,
    station_id: i32,
    pub station: &'a GroundTruth,
}

pub(crate) struct SnapTest {
    pub row: SnapRow,
    pub is_right: bool,
}

pub(crate) async fn scoring_sites(client: &impl GenericClient, stations: &BTreeMap<i32, GroundTruth>) -> Result<Vec<(i32, i32)>, StoreError> {
    let ids: Vec<i32> = stations.keys().copied().collect();
    let rows = client
        .query(
            "SELECT k.observed_site_id, k.station_id FROM observations.site_links k
             JOIN observations.observed_sites s ON s.id = k.observed_site_id AND s.retired_at IS NULL
             WHERE k.kind = 'matched' AND k.station_id = ANY($1)
             ORDER BY 1",
            &[&ids],
        )
        .await?;
    Ok(rows.iter().map(|row| (row.get(0), row.get(1))).collect())
}

pub(crate) async fn estimate_batch(
    client: &Client,
    calibrated: &Arc<Calibrated>,
    batch: &[(i32, i32)],
) -> Result<Vec<(SiteInput, Option<Estimate>)>, StoreError> {
    let ids: Vec<i32> = batch.iter().map(|&(site_id, _)| site_id).collect();
    in_parallel(load_inputs(client, &ids, calibrated).await?, calibrated.clone(), own_estimate).await
}

pub(crate) fn scored_of<'a>(
    estimated: &'a [(SiteInput, Option<Estimate>)],
    batch: &[(i32, i32)],
    stations: &'a BTreeMap<i32, GroundTruth>,
) -> Vec<Scored<'a>> {
    let station_of: BTreeMap<i32, i32> = batch.iter().copied().collect();
    estimated
        .iter()
        .filter_map(|(input, estimate)| {
            let station_id = *station_of.get(&input.site_id)?;
            Some(Scored { input, estimate: estimate.as_ref()?, station_id, station: stations.get(&station_id)? })
        })
        .collect()
}

pub(crate) async fn test_snaps(
    client: &Client,
    calibrated: &Calibrated,
    scored: &[Scored<'_>],
    rules: Rules,
) -> Result<Vec<Vec<SnapTest>>, StoreError> {
    let site_ids: Vec<i32> = scored.iter().map(|site| site.input.site_id).collect();
    let facts = load_facts(client, &site_ids).await?;
    let shown: Vec<(&Scored, Shown)> = scored
        .iter()
        .filter_map(|site| {
            let facts = facts.get(&site.input.site_id)?;
            let shown = Shown {
                lead: site.input.site_id,
                members: vec![site.input.site_id],
                point: site.estimate.point,
                uncertainty_m: site.estimate.uncertainty_m,
                plmn: facts.plmn.clone(),
                operator_id: facts.operator_id,
            };
            Some((site, shown))
        })
        .collect();
    let nearby = load_nearby(client, &shown.iter().map(|(_, shown)| shown).collect::<Vec<_>>(), rules).await?;

    let station_ids: Vec<i32> = scored.iter().map(|site| site.station_id).collect();
    let linked_sites: BTreeSet<(i32, i32)> = client
        .query("SELECT so.station_id, so.official_site_id FROM public.stations_official_sites so WHERE so.station_id = ANY($1)", &[&station_ids])
        .await?
        .iter()
        .map(|row| (row.get(0), row.get(1)))
        .collect();
    let other_ids: Vec<i32> = nearby.values().flat_map(|near| near.other_sites.iter().map(|other| other.id)).collect();
    let other_locations: BTreeMap<i32, Option<i32>> = client
        .query(
            "SELECT k.observed_site_id, st.location_id FROM observations.site_links k JOIN public.stations st ON st.id = k.station_id
             WHERE k.kind = 'matched' AND k.observed_site_id = ANY($1)",
            &[&other_ids],
        )
        .await?
        .iter()
        .map(|row| (row.get(0), row.get(1)))
        .collect();

    let mut tested = Vec::with_capacity(shown.len());
    for (site, shown) in &shown {
        let mut near = nearby.get(&shown.lead).cloned().unwrap_or_else(Nearby::default);
        near.locations.retain(|location| location.id != site.station.location_id || location.carries_other_operators);
        let candidates = candidates_for(shown, &near);
        let is_right = |candidate: &Candidate| match candidate.target {
            Target::Location(id) => id == site.station.location_id,
            Target::OfficialSite(id) => {
                linked_sites.contains(&(site.station_id, id)) || distance_meters(candidate.point, site.station.point) <= RIGHT_WITHIN_M
            }
            Target::OtherSite(id) => other_locations.get(&id).copied().flatten() == Some(site.station.location_id),
            Target::Candidate(_) => distance_meters(candidate.point, site.station.point) <= RIGHT_WITHIN_M,
        };
        let rows = tokio::task::block_in_place(|| snap_rows(shown.lead, &site.input.site, site.estimate, &candidates, calibrated));
        tested.push(rows.into_iter().map(|row| SnapTest { is_right: is_right(&row.candidate), row }).collect());
    }
    Ok(tested)
}
