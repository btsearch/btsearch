export default {
  officialDataUpdate: {
    title: "Nowe dane: {source}",
    body: "Zaimportowaliśmy najnowsze dane z rejestru",
  },
  submissionApproved: {
    title: "Zgłoszenie zatwierdzone",
    body: "Twoje zmiany są już w bazie",
  },
  submissionApprovalsGrouped: {
    title: "Zgłoszenia zatwierdzone",
    body: "Zatwierdzone zgłoszenia: {count}",
  },
  submissionRejected: {
    title: "Zgłoszenie odrzucone",
    body: "Twoje zmiany nie trafiły do bazy",
  },
  submissionPhotoUploadFailed: {
    title: "Zgłoszenie usunięte, bo nie udało się przesłać zdjęć",
    body: "Wyślij je ponownie razem ze zdjęciami",
  },
  newSubmission: {
    title: "Nowe zgłoszenie",
    body: "Nowe zgłoszenie czeka na rozpatrzenie",
  },
  stationCellsChanged: {
    title: "Zmieniono komórki stacji",
    body: "Na obserwowanej stacji zmieniły się komórki",
  },
  stationPhotosAdded: {
    title: "Dodano zdjęcia stacji",
    body: "Obserwowana stacja ma nowe zdjęcia",
  },
  stationCommentApproved: {
    title: "Nowy komentarz na stacji",
    body: "Obserwowana stacja ma nowy komentarz",
  },
  stationOfficialPermitAdded: {
    title: "Zmieniono pozwolenia stacji",
    body: "Na obserwowanej stacji zmieniły się pozwolenia",
  },
  commentMention: {
    title: "Wzmianka w komentarzu",
    body: "Ktoś wspomina o Tobie w komentarzu do stacji",
  },
  labels: {
    station: "Stacja",
    submittedBy: "Od",
    reviewerName: "Sprawdzone przez",
    reviewerNote: "Notatka",
    cellsAdded: "Dodane komórki",
    cellsRemoved: "Usunięte komórki",
    cellsUpdated: "Zmienione komórki",
    permitsAdded: "Dodane pozwolenia",
    permitsDeleted: "Usunięte pozwolenia",
    officialSitesAdded: "Dodane stacje z rejestru",
    officialSiteDeleted: "Stacja usunięta z rejestru",
    count: "Zdarzenia",
  },
} as const;
