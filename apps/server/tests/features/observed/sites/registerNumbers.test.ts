import { describe, expect, it } from "vitest";

import {
  type RegisterLink,
  decisiveRegisteredSite,
  registerNumberOf,
  registeredSiteOf,
} from "../../../../src/features/observed/sites/registerNumbers.js";

describe("the register's number for a site", () => {
  const point = { latitude: 54.3497, longitude: 16.7794 };
  const link: RegisterLink = { observedSiteId: 7310, officialSiteId: 55120, operatorId: 4, siteId: "BT33362", stationId: null, point };

  it("is named only when exactly one free number is named for the operator", () => {
    expect(registerNumberOf([link], 4)).toEqual({ officialSiteId: 55120, operatorId: 4, siteId: "BT33362", stationId: null, point });
    expect(registerNumberOf([link, { ...link, officialSiteId: 55121, siteId: "BT33363" }], 4)).toBeNull();
    expect(registerNumberOf([{ ...link, stationId: 47558 }], 4)).toBeNull();
    expect(registerNumberOf([link], 2)).toBeNull();
  });

  it("names the station that already has the number, for any operator of the site's network", () => {
    expect(registeredSiteOf([{ ...link, stationId: 47558 }], [2, 4])).toMatchObject({ siteId: "BT33362", stationId: 47558 });
  });

  it("names nothing when the network's operators give different numbers", () => {
    expect(registeredSiteOf([link, { ...link, operatorId: 2, siteId: "33362" }], [2, 4])).toBeNull();
  });
});

describe("the register number that decides a site", () => {
  const OWN = 1;
  const PARTNER = 2;
  const STATION_A = 20;
  const STATION_B = 21;
  const ownNumber: RegisterLink = {
    observedSiteId: 5,
    officialSiteId: 28757,
    operatorId: OWN,
    siteId: "40914",
    stationId: STATION_A,
    point: { latitude: 54.3006, longitude: 16.5017 },
  };
  const partnerNumber: RegisterLink = { ...ownNumber, officialSiteId: 28758, operatorId: PARTNER, siteId: "BT40914", stationId: STATION_B };

  it("takes the site's own operator's number when a partner's number disagrees", () => {
    expect(decisiveRegisteredSite([partnerNumber, ownNumber], [OWN, PARTNER])).toMatchObject({ operatorId: OWN, stationId: STATION_A });
  });

  it("takes the own operator's free number when a partner's number has a station", () => {
    expect(decisiveRegisteredSite([partnerNumber, { ...ownNumber, stationId: null }], [OWN, PARTNER])).toMatchObject({
      operatorId: OWN,
      stationId: null,
    });
  });

  it("falls back to a partner's number held by a station", () => {
    expect(decisiveRegisteredSite([partnerNumber], [OWN, PARTNER])).toMatchObject({ operatorId: PARTNER, stationId: STATION_B });
  });

  it("leaves a partner's free number undecided", () => {
    expect(decisiveRegisteredSite([{ ...partnerNumber, stationId: null }], [OWN, PARTNER])).toBeNull();
  });
});
