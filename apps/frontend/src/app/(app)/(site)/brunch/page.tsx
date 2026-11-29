export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { BrunchPilot } from '@gitroom/frontend/components/brunch/brunch.pilot';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';

export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Brunch`,
  description: '',
};

export default async function Page() {
  return <BrunchPilot />;
}
