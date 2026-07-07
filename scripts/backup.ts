import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { FocalboardClient } from '../src/focalboard/client.js';
import type { Board, Card, Team } from '../src/focalboard/types.js';

interface BoardBackup {
  board: Board;
  cards: Card[];
}

interface TeamBackup {
  team: Team;
  boards: BoardBackup[];
}

interface Backup {
  exportedAt: string;
  host: string;
  teams: TeamBackup[];
}

async function fetchAllCards(client: FocalboardClient, boardId: string): Promise<Card[]> {
  const perPage = 200;
  const cards: Card[] = [];
  for (let page = 0; ; page++) {
    const batch = await client.listCards(boardId, page, perPage);
    cards.push(...batch);
    if (batch.length < perPage) break;
  }
  return cards;
}

async function main() {
  const config = loadConfig();
  const client = new FocalboardClient(config);

  console.log(`Backing up ${config.FOCALBOARD_HOST}...`);

  const teams = await client.listTeams();
  const teamBackups: TeamBackup[] = [];

  for (const team of teams) {
    const boards = await client.listBoards(team.id);
    const boardBackups: BoardBackup[] = [];
    for (const board of boards) {
      const cards = await fetchAllCards(client, board.id);
      boardBackups.push({ board, cards });
      console.log(`  ✓ ${board.title}: ${cards.length} cards`);
    }
    teamBackups.push({ team, boards: boardBackups });
  }

  const backup: Backup = {
    exportedAt: new Date().toISOString(),
    host: config.FOCALBOARD_HOST,
    teams: teamBackups,
  };

  const outDir = path.resolve(import.meta.dirname, '../backups');
  await mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `${backup.exportedAt.replace(/[:.]/g, '-')}.json`);
  await writeFile(outFile, JSON.stringify(backup, null, 2), 'utf-8');

  const totalCards = teamBackups.reduce(
    (sum, t) => sum + t.boards.reduce((s, b) => s + b.cards.length, 0),
    0,
  );
  console.log(`\nWrote ${outFile} (${teamBackups.length} team(s), ${totalCards} card(s) total)`);
}

main().catch((error: unknown) => {
  console.error('\nBackup failed:', error);
  process.exit(1);
});
