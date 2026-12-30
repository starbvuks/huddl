// Draws what the models make with OpenUI (MIT, github.com/thesysdev/openui). Loaded only when a message has a visual in it.
import { createRoot } from 'react-dom/client';
import { Renderer } from '@openuidev/react-lang';
import { openuiChatLibrary } from '@openuidev/react-ui/genui-lib';
import { ThemeProvider, createTheme } from '@openuidev/react-ui';
import '@openuidev/react-ui/components.css';
const roots = new WeakMap(),
  look = c =>
    createTheme({
      defaultChartPalette: c,
      textBodyDefault: '400 14px/1.55 system-ui',
      textBodyDefaultHeavy: '500 14px/1.55 system-ui',
    }); // easy to tell apart, in the room's own colours
const light = look(['#3b82f6', '#d97757', '#22a06b', '#8b5cf6', '#c98a04', '#d9508c', '#1f9fb0']),
  night = look(['#6ea2ff', '#e58f70', '#4ec28d', '#a78bfa', '#e0ac3a', '#ec7db0', '#45bccb']);
export function draw(el, code, { live, dark, onAction }) {
  let root = roots.get(el);
  if (!root) roots.set(el, (root = createRoot(el)));
  root.render(
    <ThemeProvider mode={dark ? 'dark' : 'light'} lightTheme={light} darkTheme={night}>
      <Renderer response={code} library={openuiChatLibrary} isStreaming={live} onAction={onAction} />
    </ThemeProvider>,
  );
}
