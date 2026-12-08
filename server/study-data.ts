import { writeDb, type DatabaseState, type FolderRecord } from "./store";
import type { PointTransactionRecord } from "./wallet";

type StudyRows = Pick<DatabaseState, "studySets" | "cards" | "studyGuides" | "quizAttempts" | "generationJobs"> & {
  folders: FolderRecord[];
  pointTransactions: PointTransactionRecord[];
  matchRounds: NonNullable<DatabaseState["matchRounds"]>;
  sprintRounds: NonNullable<DatabaseState["sprintRounds"]>;
};

// Open a fresh scope for each synchronous read/modify/write. Cards inherit ownership from their deck.
export function openStudyData(userId: string, allRows: DatabaseState) {
  if (!userId) throw new Error("Study data requires a user.");
  const owns = (row: { userId: string }) => row.userId === userId;
  const ownedSets = allRows.studySets.filter(owns);
  const ownedSetIds = new Set(ownedSets.map((set) => set.id));
  const data: StudyRows = {
    folders: (allRows.folders ?? []).filter(owns),
    studySets: ownedSets,
    cards: allRows.cards.filter((card) => ownedSetIds.has(card.setId)),
    studyGuides: allRows.studyGuides.filter(owns),
    quizAttempts: allRows.quizAttempts.filter(owns),
    pointTransactions: (allRows.pointTransactions ?? []).filter(owns),
    matchRounds: (allRows.matchRounds ?? []).filter(owns),
    sprintRounds: (allRows.sprintRounds ?? []).filter(owns),
    generationJobs: allRows.generationJobs.filter(owns),
  };

  function merge<T extends { id: string }>(outside: T[], inside: T[]): T[] {
    const ids = new Set(outside.map((row) => row.id));
    for (const row of inside) {
      if (ids.has(row.id)) throw new Error("Duplicate study record ID.");
      ids.add(row.id);
    }
    return [...outside, ...inside];
  }

  return {
    data,
    save() {
      const setIds = new Set(data.studySets.map((set) => set.id));
      const folderIds = new Set(data.folders.map((folder) => folder.id));
      const studyItems = [...data.studySets, ...data.studyGuides];
      const ownerRows = [...studyItems, ...data.folders, ...data.quizAttempts, ...data.generationJobs, ...data.pointTransactions];
      if (!ownerRows.every(owns) || data.matchRounds.some(r => !owns(r) || !setIds.has(r.setId)) ||
          data.sprintRounds.some(r => !owns(r) || !setIds.has(r.setId)) ||
          studyItems.some((item) => item.folderId != null && !folderIds.has(item.folderId)) ||
          data.cards.some((card) => !setIds.has(card.setId)) ||
          data.studyGuides.some((guide) => guide.setId !== null && !setIds.has(guide.setId)) ||
          data.quizAttempts.some((attempt) => !setIds.has(attempt.setId))) {
        throw new Error("Study record is outside the current user's scope.");
      }
      return writeDb({
        ...allRows,
        folders: merge((allRows.folders ?? []).filter((row) => !owns(row)), data.folders),
        studySets: merge(allRows.studySets.filter((row) => !owns(row)), data.studySets),
        cards: merge(allRows.cards.filter((card) => !ownedSetIds.has(card.setId)), data.cards),
        studyGuides: merge(allRows.studyGuides.filter((row) => !owns(row)), data.studyGuides),
        quizAttempts: merge(allRows.quizAttempts.filter((row) => !owns(row)), data.quizAttempts),
        pointTransactions: merge((allRows.pointTransactions ?? []).filter((row) => !owns(row)), data.pointTransactions),
        matchRounds: merge((allRows.matchRounds ?? []).filter(row => !owns(row)), data.matchRounds),
        sprintRounds: merge((allRows.sprintRounds ?? []).filter(row => !owns(row)), data.sprintRounds),
        generationJobs: merge(allRows.generationJobs.filter((row) => !owns(row)), data.generationJobs),
      }, allRows);
    },
  };
}
