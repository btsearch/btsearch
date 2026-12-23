use std::collections::BTreeMap;

use engine_estimate::calibration::AreaClass;
use engine_geo::Point;
use tokio_postgres::GenericClient;

use crate::StoreError;
use crate::calibrated::area_classes;
use crate::ground_truth::GROUND_TRUTH;
use crate::nightly::Half;

#[derive(Debug, Clone)]
pub(crate) struct GroundTruth {
    pub point: Point,
    pub location_id: i32,
    pub area_class: AreaClass,
    pub country_code: String,
}

pub(crate) async fn ground_truth(client: &impl GenericClient, half: Half) -> Result<BTreeMap<i32, GroundTruth>, StoreError> {
    let rows = client
        .query(
            &format!(
                "SELECT st.id, l.latitude, l.longitude, st.location_id, r.country_code::text FROM public.stations st
                 JOIN public.locations l ON l.id = st.location_id
                 JOIN public.regions r ON r.id = l.region_id
                 WHERE st.id % 2 = $1 AND {GROUND_TRUTH}"
            ),
            &[&half.parity()],
        )
        .await?;
    let places: Vec<(i32, Point)> = rows.iter().map(|row| (row.get(0), Point::new(row.get(1), row.get(2)))).collect();
    let classes = area_classes(client, &places).await?;
    Ok(rows
        .iter()
        .zip(places)
        .map(|(row, (id, point))| {
            let area_class = classes.get(&id).copied().unwrap_or(AreaClass::Country);
            let truth = GroundTruth { point, location_id: row.get(3), area_class, country_code: row.get(4) };
            (id, truth)
        })
        .collect())
}
