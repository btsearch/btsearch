use std::collections::BTreeMap;

use engine_geo::plane::distance_meters;
use engine_geo::square::square_centre;

use crate::Estimate;
use crate::estimate::UNKNOWN_SPREAD_M;
use crate::input::{CENTI_PER_UNIT, Site, Technology};

const NEAREST_LIMIT_M: i32 = 1_500;
const NEAR_LIMIT_M: i32 = 3_500;
const FARTHEST_LIMIT_M: i32 = 15_000;
const NEAREST_LIMIT_FROM_DBM: f64 = -75.0;
const NEAR_LIMIT_FROM_DBM: f64 = -85.0;
const AXIS_ROUNDING_M: f64 = 1.0;

struct HeardSquare {
    square: u64,
    level_dbm: f64,
}

fn two_strongest_squares(site: &Site) -> Option<[HeardSquare; 2]> {
    let mut levels: BTreeMap<u64, f64> = BTreeMap::new();
    for bin in site.cells.iter().flat_map(|cell| &cell.bins).filter(|bin| bin.weight_milli > 0) {
        let level_dbm = bin.level_wsum as f64 / bin.weight_milli as f64 / CENTI_PER_UNIT;
        levels.entry(bin.square).and_modify(|highest| *highest = highest.max(level_dbm)).or_insert(level_dbm);
    }
    let mut squares: Vec<HeardSquare> = levels.into_iter().map(|(square, level_dbm)| HeardSquare { square, level_dbm }).collect();
    squares.sort_by(|a, b| b.level_dbm.total_cmp(&a.level_dbm).then(a.square.cmp(&b.square)));
    let mut strongest = squares.into_iter();
    Some([strongest.next()?, strongest.next()?])
}

fn limit_at(level_dbm: f64) -> i32 {
    if level_dbm >= NEAREST_LIMIT_FROM_DBM {
        NEAREST_LIMIT_M
    } else if level_dbm >= NEAR_LIMIT_FROM_DBM {
        NEAR_LIMIT_M
    } else {
        FARTHEST_LIMIT_M
    }
}

fn is_at_cap(estimate: &Estimate) -> bool {
    f64::from(estimate.ellipse_major_m) >= UNKNOWN_SPREAD_M * estimate.ellipse_scale - AXIS_ROUNDING_M
}

pub fn level_limit_m(site: &Site, estimate: &Estimate) -> Option<i32> {
    if estimate.evidence.ta_sample_count > 0 || site.cells.iter().any(|cell| cell.technology != Technology::Lte) {
        return None;
    }
    let strongest = two_strongest_squares(site)?;
    let limit_m = limit_at(strongest[1].level_dbm);
    if is_at_cap(estimate) && limit_m > NEAR_LIMIT_M {
        return None;
    }
    let is_near = |heard: &HeardSquare| distance_meters(estimate.point, square_centre(heard.square)) <= f64::from(limit_m);
    strongest.iter().all(is_near).then_some(limit_m)
}

#[cfg(test)]
mod tests {
    use engine_geo::Point;
    use engine_geo::plane::LocalPlane;
    use engine_geo::square::square_at;

    use super::*;
    use crate::Evidence;
    use crate::calibration::AreaClass;
    use crate::input::{Bin, Cell};

    const POINT: Point = Point { latitude: 52.2297, longitude: 21.0122 };
    const ELLIPSE_SCALE: f64 = 9.0;
    const RADIUS_AT_CAP_M: i32 = 45_000;

    fn square_north_of_the_point(distance_m: f64) -> u64 {
        square_at(LocalPlane::around(POINT).to_point(0.0, distance_m))
    }

    fn bin(square: u64, level_dbm: f64, weight_milli: i64) -> Bin {
        Bin {
            square,
            sample_count: 1,
            weight_milli,
            serving_weight_milli: weight_milli,
            level_wsum: (level_dbm * CENTI_PER_UNIT).round() as i64 * weight_milli,
            offset_x_wsum: 0,
            offset_y_wsum: 0,
            quality_weight_milli: 0,
            quality_wsum: 0,
            sinr_weight_milli: 0,
            sinr_wsum: 0,
            stationary_count: 0,
            first_seen_on: 20_400,
            last_seen_on: 20_400,
        }
    }

    fn cell(technology: Technology, bins: Vec<Bin>) -> Cell {
        Cell { key: 1, technology, area_class: AreaClass::Town, channel: None, bins, timing_advance: Vec::new() }
    }

    fn site(cells: Vec<Cell>) -> Site {
        Site { cells, handovers: Vec::new(), contributor_count: 1, person_count: 1 }
    }

    fn heard(squares: &[(f64, f64)]) -> Site {
        let bins = squares.iter().map(|&(level_dbm, distance_m)| bin(square_north_of_the_point(distance_m), level_dbm, 1_000)).collect();
        site(vec![cell(Technology::Lte, bins)])
    }

    fn fit(radius_m: i32, ta_sample_count: i64) -> Estimate {
        Estimate {
            point: POINT,
            cost: 0.0,
            uncertainty_m: radius_m,
            ellipse_major_m: radius_m,
            ellipse_minor_m: radius_m,
            ellipse_azimuth_deg: 0,
            ellipse_scale: ELLIPSE_SCALE,
            alternative_point: None,
            disagreeing_cells: Vec::new(),
            cells: Vec::new(),
            evidence: Evidence {
                sample_count: 2,
                contributor_count: 1,
                person_count: 1,
                bin_count: 2,
                ta_sample_count,
                gsm_ta_sample_count: 0,
                angular_coverage_deg: 0,
                distinct_days: 1,
                max_distance_m: 50,
            },
        }
    }

    #[test]
    fn the_second_strongest_square_bounds_a_fit_without_timing_advance() {
        let cases: [(&[(f64, f64)], i32, Option<i32>, &str); 13] = [
            (&[(-60.0, 0.0), (-84.0, 50.0), (-100.0, 100.0)], 6_000, Some(3_500), "one odd reading does not decide"),
            (&[(-74.0, 0.0), (-75.0, 50.0)], 6_000, Some(1_500), "-75 dBm is still near"),
            (&[(-70.0, 0.0), (-75.01, 50.0)], 6_000, Some(3_500), "just under -75 dBm"),
            (&[(-70.0, 0.0), (-85.0, 50.0)], 6_000, Some(3_500), "-85 dBm still sets the middle limit"),
            (&[(-70.0, 0.0), (-85.01, 50.0)], 20_000, Some(15_000), "just under -85 dBm"),
            (&[(-70.0, 0.0), (-70.0, 50.0)], 420, Some(1_500), "the limit holds for a tighter fit too"),
            (&[(-70.0, 0.0)], 6_000, None, "one square is not enough"),
            (&[(-70.0, 0.0), (-70.0, 2_000.0)], 6_000, None, "one of the two squares lies beyond the limit"),
            (&[(-70.0, 0.0), (-72.0, 50.0)], RADIUS_AT_CAP_M, Some(1_500), "the nearest limit holds at the cap"),
            (&[(-70.0, 0.0), (-80.0, 50.0)], RADIUS_AT_CAP_M, Some(3_500), "the middle limit holds at the cap"),
            (&[(-90.0, 0.0), (-95.0, 50.0)], RADIUS_AT_CAP_M, None, "the farthest limit does not hold at the cap"),
            (&[(-90.0, 0.0), (-95.0, 50.0)], RADIUS_AT_CAP_M - 1, None, "a metre of rounding still counts as the cap"),
            (&[(-90.0, 0.0), (-95.0, 50.0)], RADIUS_AT_CAP_M - 2, Some(15_000), "just under the cap"),
        ];
        for (squares, radius_m, expected, case) in cases {
            assert_eq!(level_limit_m(&heard(squares), &fit(radius_m, 0)), expected, "{case}");
        }
    }

    #[test]
    fn timing_advance_or_a_cell_of_another_technology_sets_no_limit() {
        let strong = heard(&[(-70.0, 0.0), (-70.0, 50.0)]);
        assert_eq!(level_limit_m(&strong, &fit(6_000, 1)), None);
        let mut mixed = strong;
        mixed.cells.push(cell(Technology::Gsm, Vec::new()));
        assert_eq!(level_limit_m(&mixed, &fit(6_000, 0)), None);
    }

    #[test]
    fn a_square_counts_once_and_rows_without_weight_do_not_count() {
        let (here, beside) = (square_north_of_the_point(0.0), square_north_of_the_point(50.0));
        let two_cells = |other: Bin| site(vec![cell(Technology::Lte, vec![bin(here, -70.0, 1_000)]), cell(Technology::Lte, vec![other])]);
        assert_eq!(level_limit_m(&two_cells(bin(here, -72.0, 1_000)), &fit(6_000, 0)), None);
        assert_eq!(level_limit_m(&two_cells(bin(beside, -72.0, 0)), &fit(6_000, 0)), None);
        assert_eq!(level_limit_m(&two_cells(bin(beside, -72.0, 3_000)), &fit(6_000, 0)), Some(1_500));
    }

    #[test]
    fn a_square_is_as_strong_as_its_strongest_cell() {
        let (here, beside) = (square_north_of_the_point(0.0), square_north_of_the_point(50.0));
        let strong = cell(Technology::Lte, vec![bin(here, -70.0, 1_000), bin(beside, -72.0, 1_000)]);
        let weak = cell(Technology::Lte, vec![bin(here, -90.0, 1_000)]);
        assert_eq!(level_limit_m(&site(vec![strong, weak]), &fit(6_000, 0)), Some(1_500));
    }
}
