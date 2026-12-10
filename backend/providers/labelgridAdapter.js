/**
 * Adaptador oficial modelado nos endpoints públicos da LabelGrid API
 * Referência: https://api.labelgrid.com/docs/api
 *
 * Para ativar em produção ou sandbox:
 *   DISTRIBUTION_MODE=labelgrid
 *   LABELGRID_BASE_URL=https://api.labelgrid.com/api/public
 *   LABELGRID_API_TOKEN=seu_bearer_token
 */

class LabelGridAdapter {
  constructor({ baseUrl, apiToken }) {
    this.baseUrl = (baseUrl || 'https://api.labelgrid.com/api/public').replace(/\/$/, '');
    this.apiToken = apiToken || '';
  }

  isConfigured() {
    return Boolean(this.apiToken && this.apiToken.trim().length > 0);
  }

  async request(endpoint, options = {}) {
    if (!this.isConfigured()) {
      throw new Error('LABELGRID_API_TOKEN não configurado no ambiente.');
    }

    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${this.apiToken}`,
      ...(options.headers || {})
    };

    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers
    });

    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }

    if (!res.ok) {
      const msg = data.message || data.error || `LabelGrid HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      err.code = data.error_code || 'LABELGRID_ERROR';
      err.details = data;
      throw err;
    }

    return data;
  }

  // GET /api/public/me
  getAccountInfo() {
    return this.request('/me', { method: 'GET' });
  }

  // GET /api/public/releases
  listReleases() {
    return this.request('/releases', { method: 'GET' });
  }

  // POST /api/public/releases
  createRelease(payload) {
    return this.request('/releases', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  // PATCH /api/public/releases/{release}
  updateRelease(releaseId, payload) {
    return this.request(`/releases/${encodeURIComponent(releaseId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  }

  // DELETE /api/public/releases/{release}
  deleteRelease(releaseId) {
    return this.request(`/releases/${encodeURIComponent(releaseId)}`, {
      method: 'DELETE'
    });
  }

  // POST /api/public/releases/{release}/photo
  uploadReleaseArtwork(releaseId, formData) {
    return this.request(`/releases/${encodeURIComponent(releaseId)}/photo`, {
      method: 'POST',
      body: formData
    });
  }

  // POST /api/public/releases/{release}/validate
  validateRelease(releaseId) {
    return this.request(`/releases/${encodeURIComponent(releaseId)}/validate`, {
      method: 'POST'
    });
  }

  // POST /api/public/releases/{release}/distribute
  distributeRelease(releaseId, outlets = []) {
    return this.request(`/releases/${encodeURIComponent(releaseId)}/distribute`, {
      method: 'POST',
      body: JSON.stringify({ outlets })
    });
  }

  // GET /api/public/releases/{release}/delivery-status
  getDeliveryStatus(releaseId) {
    return this.request(`/releases/${encodeURIComponent(releaseId)}/delivery-status`, {
      method: 'GET'
    });
  }

  // GET /api/public/tracks/{track}/file-upload-attempts/{uploadAttempt}
  getAudioUploadStatus(trackId, uploadAttemptId) {
    return this.request(
      `/tracks/${encodeURIComponent(trackId)}/file-upload-attempts/${encodeURIComponent(uploadAttemptId)}`,
      { method: 'GET' }
    );
  }
}

module.exports = { LabelGridAdapter };
