const API_URL = import.meta.env.VITE_API_URL || ''

export async function apiFetch(path, { token, headers, ...options } = {}) {
  let response
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
  } catch (error) {
    throw new Error('Unable to reach the server. Is the API running?')
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(
      data.error ||
        (response.status >= 500
          ? 'The API did not answer. Start the server and try again.'
          : 'Request failed')
    )
  }

  return data
}
