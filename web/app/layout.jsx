import './globals.css';
import { LightField } from './LightField.jsx';
import { GlassFilters } from './GlassFilters.jsx';

export const metadata = {
  title: 'Claude Orchestra',
  description: 'LAN orchestration for multiple Claude Code accounts.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <LightField />
        <GlassFilters />
        {children}
      </body>
    </html>
  );
}
