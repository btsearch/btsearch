use std::collections::BTreeMap;

use engine_batch::document::{Measurement, Role, Snapshot};

use crate::blocks::BlockedFields;
use crate::calendar::Day;
use crate::deltas::{Carrier, CarrierRole, CarrierSetKey, CarrierSighting, Deltas, Seen, absorb_into, keep_the_smaller};
use crate::identity::{CellIdentity, Rat};

use super::{Context, Reading};

const MAX_CARRIERS: usize = 32;

pub(super) struct SetAnchor {
    identity: CellIdentity,
    day: Day,
}

pub(super) struct Member {
    carrier: Carrier,
    identity: Option<CellIdentity>,
    is_held: bool,
}

pub(super) fn set_anchor_of(reading: &Reading, day: Day) -> Option<SetAnchor> {
    let identity = reading.entry.identity.as_ref().filter(|identity| matches!(identity.rat, Rat::Lte | Rat::Nr))?;
    (reading.measurement.role == Role::Serving).then(|| SetAnchor { identity: identity.clone(), day })
}

pub(super) fn member_of(reading: &Reading, blocked: &BlockedFields) -> Option<Member> {
    let role = CarrierRole::of(reading.measurement.role)?;
    let entry = reading.entry;
    if !matches!(entry.rat, Rat::Lte | Rat::Nr) {
        return None;
    }
    let carrier = Carrier { role, rat: entry.rat, channel: blocked.channel.keep(entry.channel)?, pci: blocked.pci.keep(entry.code)? };
    Some(Member { carrier, identity: entry.identity.clone(), is_held: blocked.channel.is_held() || blocked.pci.is_held() })
}

pub(super) fn add_carrier_set(context: &Context, deltas: &mut Deltas, snapshot: &Snapshot, anchor: &SetAnchor, members: Vec<Option<Member>>) {
    if members.is_empty() || members.len() > MAX_CARRIERS || snapshot.measurements.iter().any(has_a_guessed_role) {
        return;
    }
    let Some(members) = members.into_iter().collect::<Option<Vec<Member>>>() else {
        return;
    };
    let held = members.iter().any(|member| member.is_held);
    let mut carriers: BTreeMap<Carrier, Option<CellIdentity>> = BTreeMap::new();
    for member in members {
        keep_the_smaller(carriers.entry(member.carrier).or_default(), member.identity.as_ref());
    }
    let (members, identities) = carriers.into_iter().unzip();
    let key = CarrierSetKey { anchor: anchor.identity.clone(), members, held };
    let sighting = CarrierSighting { sample_count: 1, contributor_bits: context.contributor_bit, seen: Seen::on(anchor.day), identities };
    absorb_into(&mut deltas.carrier_sets, key, sighting);
}

fn has_a_guessed_role(measurement: &Measurement) -> bool {
    let derived = measurement.derived.iter().flatten().any(|field| field == "role");
    derived || measurement.corrected.as_ref().is_some_and(|corrected| corrected.contains_key("role"))
}
