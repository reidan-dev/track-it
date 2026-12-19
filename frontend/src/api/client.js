import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  timeout: 15000,
})

const isPublicUrl = (url = '') => url.startsWith('/public/')
const isAuthUrl = (url = '') => url.startsWith('/auth/login') || url.startsWith('/auth/refresh')

api.interceptors.request.use((config) => {
  if (!isPublicUrl(config.url)) {
    const token = localStorage.getItem('access_token')
    if (token) config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Dedupe concurrent refreshes: parallel 401s share one in-flight refresh.
let refreshPromise = null

function doRefresh() {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(
        `${API_URL}/auth/refresh`,
        { refresh_token: localStorage.getItem('refresh_token') },
        { withCredentials: true, timeout: 15000 }
      )
      .then(({ data }) => {
        localStorage.setItem('access_token', data.access_token)
        if (data.refresh_token) localStorage.setItem('refresh_token', data.refresh_token)
        return data.access_token
      })
      .finally(() => { refreshPromise = null })
  }
  return refreshPromise
}

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const url = err.config?.url || ''
    if (
      err.response?.status === 401 &&
      !err.config?._retry &&
      !isAuthUrl(url) &&
      !isPublicUrl(url)
    ) {
      err.config._retry = true
      try {
        const token = await doRefresh()
        err.config.headers.Authorization = `Bearer ${token}`
        return api(err.config)
      } catch {
        localStorage.removeItem('access_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('trackit-query-cache')
        window.location.href = '/login'
      }
    }
    return Promise.reject(err)
  }
)

export default api
