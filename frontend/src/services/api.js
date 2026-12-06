import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
});

// Attach JWT token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Several parts of the page ask for the same thing at the same moment (the team
// list, the auction session). While a GET is still on its way, later identical
// calls share it instead of making the server answer the same question again.
const inFlight = new Map();
const plainGet = api.get.bind(api);
api.get = (url, config) => {
  const key = url + JSON.stringify(config?.params ?? null) + (localStorage.getItem('token') ?? '');
  if (config?.signal) return plainGet(url, config);
  if (inFlight.has(key)) return inFlight.get(key);
  const request = plainGet(url, config).finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
};

export default api;
