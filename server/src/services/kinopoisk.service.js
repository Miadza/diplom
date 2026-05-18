import axios from 'axios';

const api = axios.create({
  baseURL: 'https://kinopoiskapiunofficial.tech/api',
  headers: { 'X-API-KEY': process.env.KINOPOISK_API_KEY || '' },
  timeout: 12000,
});

export function normalizeMovie(movie = {}) {
  return {
    kinopoiskId: movie.kinopoiskId || movie.filmId,
    nameRu: movie.nameRu || movie.nameOriginal || movie.nameEn || 'Без названия',
    nameOriginal: movie.nameOriginal || movie.nameEn || '',
    posterUrlPreview: movie.posterUrlPreview || movie.posterUrl || '',
    posterUrl: movie.posterUrl || movie.posterUrlPreview || '',
    coverUrl: movie.coverUrl || '',
    logoUrl: movie.logoUrl || '',
    year: movie.year || '',
    rating: Number(movie.ratingKinopoisk || movie.rating || movie.ratingImdb || 0) || 0,
    genres: movie.genres || [],
    countries: movie.countries || [],
    type: movie.type || 'FILM',
    filmLength: movie.filmLength || '',
    slogan: movie.slogan || '',
    description: movie.description || movie.shortDescription || '',
    shortDescription: movie.shortDescription || '',
  };
}

function titleIncludes(movie, keyword = '') {
  const text = `${movie.nameRu || ''} ${movie.nameOriginal || ''}`.toLowerCase();
  return text.includes(String(keyword).toLowerCase().trim());
}

function relevance(movie, { keyword, genre, yearFrom, country, type }) {
  let score = 0;
  if (keyword && titleIncludes(movie, keyword)) score += 45;
  if (genre && movie.genres?.some((g) => g.genre?.toLowerCase() === genre.toLowerCase())) score += 25;
  if (country && movie.countries?.some((c) => c.country?.toLowerCase() === country.toLowerCase())) score += 20;
  if (yearFrom && Number(movie.year) >= Number(yearFrom)) score += 10;
  if (type && type !== 'ALL' && movie.type === type) score += 10;
  score += Math.min(Number(movie.rating) || 0, 10);
  return score;
}

export async function getFilters() {
  const { data } = await api.get('/v2.2/films/filters');
  return data;
}

export async function getSuggestions(keyword = '') {
  const q = String(keyword || '').trim();
  if (q.length < 2) return [];
  const { data } = await api.get('/v2.1/films/search-by-keyword', { params: { keyword: q, page: 1 } });
  return (data.films || [])
    .map(normalizeMovie)
    .filter((m) => m.kinopoiskId)
    .slice(0, 8);
}

export async function getMovieDetails(id) {
  const { data } = await api.get(`/v2.2/films/${id}`);
  let staff = [];
  try {
    const staffResponse = await api.get('/v1/staff', { params: { filmId: id } });
    staff = staffResponse.data || [];
  } catch {
    staff = [];
  }

  const directors = staff
    .filter((person) => String(person.professionKey || '').toUpperCase() === 'DIRECTOR')
    .slice(0, 6)
    .map((person) => person.nameRu || person.nameEn)
    .filter(Boolean);

  const actors = staff
    .filter((person) => String(person.professionKey || '').toUpperCase() === 'ACTOR')
    .slice(0, 12)
    .map((person) => person.nameRu || person.nameEn)
    .filter(Boolean);

  return { ...normalizeMovie(data), directors, actors };
}

export async function getMovies(params = {}) {
  const { keyword, genreId, countryId, yearFrom, yearTo, type = 'ALL', page = 1 } = params;
  let items = [];

  if (keyword) {
    const { data } = await api.get('/v2.1/films/search-by-keyword', { params: { keyword, page } });
    items = data.films || [];
  } else {
    const { data } = await api.get('/v2.2/films', {
      params: {
        genres: genreId || undefined,
        countries: countryId || undefined,
        order: 'RATING',
        type: type === 'ALL' ? 'ALL' : type,
        ratingFrom: 0,
        ratingTo: 10,
        yearFrom: yearFrom || 1980,
        yearTo: yearTo || new Date().getFullYear(),
        page,
      },
    });
    items = data.items || [];
  }

  return items
    .map(normalizeMovie)
    .filter((m) => m.kinopoiskId)
    .filter((m) => !keyword || titleIncludes(m, keyword))
    .filter((m) => !params.genre || m.genres?.some((g) => g.genre?.toLowerCase() === String(params.genre).toLowerCase()))
    .filter((m) => !params.country || m.countries?.some((c) => c.country?.toLowerCase() === String(params.country).toLowerCase()))
    .filter((m) => !type || type === 'ALL' || m.type === type)
    .filter((m) => !yearFrom || Number(m.year) >= Number(yearFrom))
    .map((m) => ({ ...m, relevance: relevance(m, params) }))
    .sort((a, b) => b.relevance - a.relevance);
}

export async function getTrends(params = {}) {
  const { type = 'ALL', page = 1 } = params;
  const { data } = await api.get('/v2.2/films', {
    params: {
      order: 'NUM_VOTE',
      type: type === 'ALL' ? 'ALL' : type,
      ratingFrom: 7,
      ratingTo: 10,
      yearFrom: 2020,
      yearTo: new Date().getFullYear(),
      page,
    },
  });
  return (data.items || []).map(normalizeMovie).filter((m) => m.kinopoiskId);
}

export async function getRandomMovie(params = {}) {
  const movies = await getMovies(params);
  if (!movies.length) return null;
  return movies[Math.floor(Math.random() * movies.length)];
}
