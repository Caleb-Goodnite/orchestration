import './globals.css';

export const metadata = {
  title: 'Orchestra',
  description: 'Claude Code orchestration for the LAN.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
