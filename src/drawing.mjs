// What a model hears about drawing. Everybody reads their brief again with every step, and the whole list of blocks was most of it while
// nearly every drawing is a table, a chart or a few cards. So these are in the brief, and the rest is a file they open when they need it.
const COMMON =
  /^(CardHeader|TextContent|Callout|Table|Col|BarChart|HorizontalBarChart|LineChart|Series|PieChart|Steps|StepsItem|ListBlock|ListItem|Separator)\(/;

/** The short guide. `at` is where the whole one is; without a block to show, the whole one is given back. */
export function shortGuide(whole, at) {
  const rules = whole.indexOf('## Component Signatures'),
    blocks = whole.split('\n').filter(l => COMMON.test(l));
  if (rules < 0 || !blocks.length) return whole;
  return `${whole.slice(0, rules).trim()}

## Blocks used most
Arguments marked with ? may be left out.
Card(children: Block[], sources?: {title: string, sourceName: string, url?: string}[]) — What \`root\` is: everything stacked from top to bottom. Write it first.
${blocks.join('\n')}

There are more: forms and buttons, tabs, foldable sections, carousels, galleries, cards with pictures, tables the user can edit, other charts, and what a press on something does. Before you use one of those, read how it is written in ${at}. Never guess a block or its arguments.`;
}
