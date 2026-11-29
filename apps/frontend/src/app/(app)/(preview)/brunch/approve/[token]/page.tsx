import { BrunchApproval } from '@gitroom/frontend/components/brunch/brunch.approval';

export const dynamic = 'force-dynamic';

export default async function Page(props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  return <BrunchApproval token={params.token} />;
}
