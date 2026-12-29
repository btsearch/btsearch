export default {
  officialDataUpdate: {
    title: "New data: {source}",
    body: "We've imported the latest register data",
  },
  submissionApproved: {
    title: "Submission approved",
    body: "Your changes are now in the database",
  },
  submissionApprovalsGrouped: {
    title: "Submissions approved",
    body: "Approved submissions: {count}",
  },
  submissionRejected: {
    title: "Submission rejected",
    body: "Your changes weren't added to the database",
  },
  submissionPhotoUploadFailed: {
    title: "Submission deleted because its photos didn't upload",
    body: "Send it again with the photos",
  },
  newSubmission: {
    title: "New submission",
    body: "A new submission is waiting for review",
  },
  stationCellsChanged: {
    title: "Station cells changed",
    body: "Cells changed on a station you watch",
  },
  stationPhotosAdded: {
    title: "Station photos added",
    body: "A station you watch has new photos",
  },
  stationCommentApproved: {
    title: "New station comment",
    body: "A station you watch has a new comment",
  },
  stationOfficialPermitAdded: {
    title: "Station permits changed",
    body: "Permits changed on a station you watch",
  },
  commentMention: {
    title: "You were mentioned in a comment",
    body: "Someone mentioned you in a station comment",
  },
  labels: {
    station: "Station",
    submittedBy: "By",
    reviewerName: "Reviewed by",
    reviewerNote: "Note",
    cellsAdded: "Cells added",
    cellsRemoved: "Cells removed",
    cellsUpdated: "Cells updated",
    permitsAdded: "Permits added",
    permitsDeleted: "Permits removed",
    officialSitesAdded: "Register stations added",
    officialSiteDeleted: "Station removed from the register",
    count: "Events",
  },
} as const;
