mod common;

use common::{Harness, corpus, fixture_upload};
use engine_store::runs::Done;

const PARENTS_THAT_DISAGREE: &str = "
    WITH children AS (
      SELECT p.contributor_bits, p.last_seen_on,
        ARRAY[p.level_0_samples, p.level_1_samples, p.level_2_samples, p.level_3_samples,
          p.level_4_samples, p.level_5_samples, p.level_6_samples, p.level_7_samples]::bigint[] AS levels,
        bit_or(c.contributor_bits) AS child_bits, max(c.last_seen_on) AS child_last_seen_on,
        ARRAY[sum(c.level_0_samples), sum(c.level_1_samples), sum(c.level_2_samples), sum(c.level_3_samples),
          sum(c.level_4_samples), sum(c.level_5_samples), sum(c.level_6_samples), sum(c.level_7_samples)]::bigint[] AS child_levels
      FROM observations.trail_squares p
      LEFT JOIN observations.trail_squares c
        ON c.zoom = 20 AND c.plmn = p.plmn AND c.rat = p.rat AND c.channel = p.channel AND c.held = p.held
        AND (c.bin >> (2 * (20 - p.zoom))) = p.bin
      WHERE p.zoom < 20
      GROUP BY p.plmn, p.rat, p.channel, p.zoom, p.bin, p.held
    )
    SELECT count(*) FROM children
    WHERE child_bits IS DISTINCT FROM contributor_bits OR child_last_seen_on IS DISTINCT FROM last_seen_on OR child_levels IS DISTINCT FROM levels";

const SQUARES_WITHOUT_SAMPLES: &str = "
    SELECT count(*) FROM observations.trail_squares
    WHERE level_0_samples + level_1_samples + level_2_samples + level_3_samples
      + level_4_samples + level_5_samples + level_6_samples + level_7_samples = 0";

const CHILDREN_WITHOUT_PARENTS: &str = "
    SELECT count(*) FROM observations.trail_squares c
    WHERE c.zoom = 20 AND NOT EXISTS (
      SELECT 1 FROM observations.trail_squares p
      WHERE p.zoom = 12 AND p.plmn = c.plmn AND p.rat = c.rat AND p.channel = c.channel AND p.held = c.held AND p.bin = c.bin >> 16
    )";

const ODD_ZOOM_SQUARES: &str = "SELECT count(*) FROM observations.trail_squares WHERE zoom % 2 = 1";

const TILE: i64 = 9_000_000;
const OTHER_TILE: i64 = 9_000_001;

const SEED_TWO_TILES: &str = "
    INSERT INTO observations.trail_squares (plmn, rat, channel, zoom, bin, held, contributor_bits, last_seen_on, level_2_samples, level_5_samples)
    SELECT '26001', 'LTE', 1300, 20, (tile << 16) + child, false, 1::bigint << (child % 3), DATE '2099-01-01' + child % 7,
      1 + child % 5, 1 + child % 5
    FROM unnest('{9000000,9000001}'::bigint[]) AS tile, unnest('{0,1,4,5,65535}'::int[]) AS child;
    INSERT INTO observations.trail_dirty_tiles (tile) VALUES (9000000), (9000001);";

const CHANGE_CHILDREN_OF_BOTH: &str = "
    UPDATE observations.trail_squares
    SET contributor_bits = contributor_bits | 8, last_seen_on = last_seen_on + 30, level_2_samples = level_2_samples + 10, level_5_samples = level_5_samples + 10
    WHERE zoom = 20;";

const PARENTS_OF_TILE: &str = "
    SELECT concat_ws(' ', s.plmn, s.rat, s.channel, s.zoom, s.bin, s.held, s.contributor_bits, s.last_seen_on, s.level_2_samples, s.level_5_samples)
    FROM observations.trail_squares s
    WHERE s.zoom < 20 AND (s.bin >> (2 * (s.zoom - 12))) = $1
    ORDER BY s.zoom, s.bin";

async fn parents_of(harness: &Harness, tile: i64) -> Vec<String> {
    let client = harness.store.database.pool.get().await.expect("a connection");
    client.query(PARENTS_OF_TILE, &[&tile]).await.expect("the parents read").iter().map(|row| row.get(0)).collect()
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn every_parent_is_the_sum_of_its_children_after_folds_and_subtractions() {
    let Some(harness) = Harness::start().await else {
        return;
    };
    let uploads = corpus(40, 4, 31);
    harness.store_and_fold(&uploads, "samsung").await;
    assert!(harness.count("SELECT count(*) FROM observations.trail_squares WHERE zoom = 20").await > 0, "the corpus leaves public trails");

    assert!(harness.store.rebuild_dirty_tiles().await.expect("the pyramid builds") > 0);
    assert_eq!(harness.count("SELECT count(*) FROM observations.trail_dirty_tiles").await, 0);
    assert_eq!(harness.count(ODD_ZOOM_SQUARES).await, 0);
    assert_eq!(harness.count("SELECT count(DISTINCT zoom) FROM observations.trail_squares").await, 5);
    assert_eq!(harness.count(PARENTS_THAT_DISAGREE).await, 0);
    assert_eq!(harness.count(CHILDREN_WITHOUT_PARENTS).await, 0);

    let withdrawn = &uploads[3];
    harness.set_status(withdrawn.upload_id, "withdrawn").await;
    if matches!(harness.store.subtract_due(withdrawn.upload_id).await.expect("the subtraction runs"), Done::Folded(_)) {
        assert!(harness.count("SELECT count(*) FROM observations.trail_dirty_tiles").await > 0, "a subtraction marks its tiles");
    }
    harness.store.rebuild_dirty_tiles().await.expect("the pyramid builds");
    assert_eq!(harness.count(PARENTS_THAT_DISAGREE).await, 0);
    assert_eq!(harness.count(SQUARES_WITHOUT_SAMPLES).await, 0);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_rebuild_leaves_the_parents_of_other_tiles_alone() {
    let Some(harness) = Harness::start().await else {
        return;
    };
    harness.execute(SEED_TWO_TILES).await;
    assert_eq!(harness.store.rebuild_dirty_tiles().await.expect("the pyramid builds"), 2);
    assert_eq!(harness.count(PARENTS_THAT_DISAGREE).await, 0);

    harness.execute(CHANGE_CHILDREN_OF_BOTH).await;
    harness.execute(&format!("INSERT INTO observations.trail_dirty_tiles (tile) VALUES ({TILE})")).await;
    let other_before = parents_of(&harness, OTHER_TILE).await;
    assert_eq!(harness.store.rebuild_dirty_tiles().await.expect("the pyramid builds"), 1);
    let rebuilt = parents_of(&harness, TILE).await;
    assert_eq!(parents_of(&harness, OTHER_TILE).await, other_before, "a tile nobody marked keeps its parents");

    harness.execute(&format!("INSERT INTO observations.trail_dirty_tiles (tile) VALUES ({OTHER_TILE})")).await;
    harness.store.rebuild_dirty_tiles().await.expect("the pyramid builds");
    assert_eq!(harness.count(PARENTS_THAT_DISAGREE).await, 0);
    assert_eq!(parents_of(&harness, TILE).await, rebuilt, "the marked tile was rebuilt in full the first time");
    assert_ne!(parents_of(&harness, OTHER_TILE).await, other_before, "the other tile's children had changed");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn trip_ends_stay_out_of_public_trails_and_in_the_persons() {
    let Some(harness) = Harness::start().await else {
        return;
    };
    let unmarked = fixture_upload("appendix-a.json", 700);
    harness.seed_phone(unmarked.device_id, "samsung").await;
    harness.store_upload(&unmarked).await;
    harness.fold(unmarked.upload_id).await;
    harness.store.rebuild_dirty_tiles().await.expect("the pyramid builds");

    assert_eq!(harness.count("SELECT count(*) FROM observations.trail_squares").await, 0, "its one reading lies in the first 100 m");
    assert_eq!(harness.count("SELECT sum(sample_count) FROM observations.person_trail_bins").await, 1);
}
