import { loadConfig } from '../src/config.js';
import { FocalboardClient } from '../src/focalboard/client.js';

async function main() {
  const config = loadConfig();
  const client = new FocalboardClient(config);

  console.log(`Connecting to ${config.FOCALBOARD_HOST} as ${config.FOCALBOARD_USERNAME}...`);

  const teams = await client.listTeams();
  console.log(`\n✓ Logged in. Teams (${teams.length}):`);
  for (const team of teams) console.log(`  - ${team.title} (${team.id})`);

  const team = teams[0];
  if (!team) {
    console.log('\nNo teams found, stopping here.');
    return;
  }

  const boards = await client.listBoards(team.id);
  console.log(`\n✓ Boards on "${team.title}" (${boards.length}):`);
  for (const board of boards) console.log(`  - ${board.title} (${board.id})`);

  const board = boards[0];
  if (!board) {
    console.log('\nNo boards found, stopping here.');
    return;
  }

  const fullBoard = await client.getBoard(board.id);
  console.log(`\n✓ Properties on "${fullBoard.title}":`);
  for (const prop of fullBoard.cardProperties) {
    console.log(`  - ${prop.name} (${prop.type})${prop.options ? `: ${prop.options.map((o) => o.value).join(', ')}` : ''}`);
  }

  const cards = await client.listCards(board.id);
  console.log(`\n✓ Cards on "${fullBoard.title}" (${cards.length}):`);
  for (const card of cards.slice(0, 10)) console.log(`  - ${card.title} (${card.id})`);

  console.log('\nAll read-only smoke checks passed.');
}

main().catch((error: unknown) => {
  console.error('\n✗ Smoke test failed:', error);
  process.exit(1);
});
