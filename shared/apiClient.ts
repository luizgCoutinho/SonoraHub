// Cliente API universal compatível com Web (HTML/React), PWA, Capacitor (iOS/Android) e React Native (Expo)
export interface RightsHolderInput {
  name: string;
  cpf_cnpj?: string;
  role: 'Produtor Fonográfico' | 'Intérprete Principal' | 'Músico Acompanhante' | 'Produtor Musical';
  percentage: number;
}

export interface RegisterPhonogramPayload {
  track_id: string;
  producer_code: string;
  recording_country?: string;
  recording_year?: number;
  association: 'ABRAMUS' | 'UBC' | 'AMAR' | 'SOCINPRO' | 'SBACEM' | 'ASSIM' | 'SICAM';
  rights_holders: RightsHolderInput[];
}

export interface SubmitDistributionPayload {
  track_id: string;
  dsps: string[];
  release_date: string;
  record_label?: string;
}

export class SonoraHubClient {
  private baseUrl: string;

  constructor(baseUrl = 'http://localhost:3333') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async uploadTrack(formData: FormData) {
    const res = await fetch(`${this.baseUrl}/api/tracks/upload`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) throw new Error((await res.json()).error || 'Erro no upload');
    return res.json();
  }

  async registerPhonogram(payload: RegisterPhonogramPayload) {
    const res = await fetch(`${this.baseUrl}/api/phonograms/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error((await res.json()).error || 'Erro ao registrar fonograma');
    return res.json();
  }

  async submitDistribution(payload: SubmitDistributionPayload) {
    const res = await fetch(`${this.baseUrl}/api/distribution/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error((await res.json()).error || 'Erro ao distribuir faixa');
    return res.json();
  }

  async listTracks() {
    const res = await fetch(`${this.baseUrl}/api/tracks`);
    if (!res.ok) throw new Error('Erro ao listar catálogo');
    return res.json();
  }

  async getCertificate(trackId: string) {
    const res = await fetch(`${this.baseUrl}/api/tracks/${trackId}/certificate`);
    if (!res.ok) throw new Error('Certificado não encontrado');
    return res.json();
  }
}
