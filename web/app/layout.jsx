import './globals.css';
import { GlassLightSource } from './LiquidGlass.jsx';

export const metadata = {
  title: 'Orchestra',
  description: 'Claude Code orchestration for the LAN.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <GlassLightSource />
        {children}
      </body>
    </html>
  );
}
