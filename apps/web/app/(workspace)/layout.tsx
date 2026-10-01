import { Workspace } from '@photo/distribution-web';

// Shared by every workspace route, so open photos survive navigation between tools.
export default function Layout({ children }: { children: React.ReactNode }) {
  return <Workspace>{children}</Workspace>;
}
