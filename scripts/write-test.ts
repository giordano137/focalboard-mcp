import { loadConfig } from '../src/config.js';
import { FocalboardClient } from '../src/focalboard/client.js';

const TEST_BOARD_TITLE = process.env.WRITE_TEST_BOARD_TITLE ?? 'AetherIQ Development Board';

async function main() {
  const config = loadConfig();
  const client = new FocalboardClient(config);

  console.log(`Connecting to ${config.FOCALBOARD_HOST}...`);
  const teams = await client.listTeams();
  const team = teams[0];
  if (!team) throw new Error('No teams found');

  const boards = await client.listBoards(team.id);
  const boardSummary = boards.find((b) => b.title === TEST_BOARD_TITLE);
  if (!boardSummary) throw new Error(`Board "${TEST_BOARD_TITLE}" not found`);
  const board = await client.getBoard(boardSummary.id);
  console.log(`Using board "${board.title}" (${board.id})`);

  console.log('\n1. create_cards');
  const [card] = await client.createCards(board, [{ title: '[focalboard-mcp write test] delete me' }]);
  if (!card) throw new Error('createCards returned no card');
  console.log(`   ✓ created "${card.title}" (${card.id})`);

  console.log('\n2. update_card');
  const updated = await client.updateCard(board, card.id, { title: '[focalboard-mcp write test] delete me (updated)' });
  console.log(`   ✓ title is now "${updated.title}"`);

  console.log('\n3. add_comment');
  const comment = await client.addComment(board.id, card.id, 'test comment from write-test.ts');
  console.log(`   ✓ comment "${comment.title}" (${comment.id})`);

  console.log('\n4. add_checklist_item');
  const item = await client.addChecklistItem(board.id, card.id, 'test checklist item', false);
  console.log(`   ✓ checklist item "${item.title}" (${item.id}), checked=${Boolean(item.fields.value)}`);

  console.log('\n5. set_checklist_item (check it)');
  await client.setChecklistItemChecked(board.id, item.id, true);
  const [checkedItem] = await client.listContentBlocks(board.id, card.id, 'checkbox');
  console.log(`   ✓ checklist item checked=${Boolean(checkedItem?.fields.value)}`);

  console.log('\n6. verify via get_card equivalent');
  const finalCard = await client.getCard(card.id);
  const comments = await client.listContentBlocks(board.id, card.id, 'comment');
  console.log(`   ✓ title="${finalCard.title}", contentOrder includes checklist item: ${finalCard.contentOrder.includes(item.id)}, comments=${comments.length}`);

  console.log('\n7. delete_card');
  await client.deleteCard(board.id, card.id);
  try {
    const stillThere = await client.getCard(card.id);
    console.log(`   card still fetchable after delete (soft-delete?): deleteAt=${stillThere.deleteAt}`);
  } catch (error) {
    console.log(`   ✓ card no longer fetchable: ${error instanceof Error ? error.message : String(error)}`);
  }

  console.log('\nAll write operations round-tripped successfully.');
}

main().catch((error: unknown) => {
  console.error('\n✗ Write test failed:', error);
  process.exit(1);
});
