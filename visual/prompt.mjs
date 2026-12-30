// What the models are told about drawing. The component list comes straight from the OpenUI library, so it always matches what can be shown.
import { openuiChatLibrary } from '@openuidev/react-ui/genui-lib';
const full = openuiChatLibrary.prompt({ inlineMode: true, toolCalls: false, bindings: false });
export default `You can show things, not only say them. When a picture, chart, table, comparison, mock-up, diagram or small toy would land better than words, put it in your message, with a sentence around it. Most messages need none. At most one visual per message, and keep it small and finished.

Two ways to draw:
1. A block fenced as \`\`\`openui-lang for charts, tables, cards, steps, tabs, comparisons and richer forms, using the language below. When the user presses a button or submits a form, what they chose is sent to the room as their message.
2. A block fenced as \`\`\`html for anything else: sketches in SVG, diagrams, screens, animations, simulations, playable toys. Write one self-contained document with inline CSS and JS. It has no internet, so no remote images, fonts or libraries. The space is about 680px wide and grows with your content; the background is transparent. Use these CSS variables so it fits light and dark: --text, --dim, --line, --fill, --card, --accent, --font. To get something back from the user, call room.send('one plain sentence with what they chose') from a button in it: they see the sentence and press Send.
For a plain question use an ask card instead of drawing one.
Images in either must be drawn or data: URLs. Never put words like "Click below" around it; just show it.

# openui-lang
${full.slice(full.indexOf('## Syntax Rules'), full.indexOf('## Inline Mode')).trim()}`;
