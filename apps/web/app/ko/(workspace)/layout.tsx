import { Workspace } from '@photo/distribution-web/workspace';

// Every route's page; in test builds, inside the studio (distribution-web).
export default function Layout({ children }: { children: React.ReactNode }) {
  return <Workspace>{children}</Workspace>;
}
