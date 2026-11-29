export interface CampaignMetrics {
  reach: number | null;
  likes: number | null;
  saves: number | null;
  profileVisits: number | null;
}

export interface MetricsProvider {
  id: string;
  load(input: { graphMediaIds: string[] }): Promise<CampaignMetrics>;
}

// The Instagram media id is stored on the publication when Postiz finishes
// the Graph API post. Pulling insights is a later provider; this one keeps
// the report shape stable so the fingerprint can already be compared.
export const pendingMetrics: MetricsProvider = {
  id: 'pending',
  async load() {
    return {
      reach: null,
      likes: null,
      saves: null,
      profileVisits: null,
    };
  },
};
