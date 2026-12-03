const $ = id => document.getElementById(id);

// REST Countries: only ask for the fields we need
const FIELDS = 'name,flags,population,capital,capitalInfo,region,subregion,languages,currencies,area';
const nf = new Intl.NumberFormat('en');

// Prevents broken HTML if a value contains special characters
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Weather code -> icon + text (WMO codes used by Open-Meteo)
function wmo(code){
  if(code===0) return ['☀️','Clear sky'];
  if(code<=2)  return ['🌤️','Partly cloudy'];
  if(code===3) return ['☁️','Overcast'];
  if(code<=48) return ['🌫️','Fog'];
  if(code<=57) return ['🌦️','Drizzle'];
  if(code<=67) return ['🌧️','Rain'];
  if(code<=77) return ['❄️','Snow'];
  if(code<=82) return ['🌧️','Rain showers'];
  if(code<=86) return ['🌨️','Snow showers'];
  return ['⛈️','Thunderstorm'];
}

// Quick-search buttons
['Japan','Brazil','Kenya','Norway','Bangladesh','Canada'].forEach(name => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = name;
  b.onclick = () => { $('q').value = name; search(name); };
  $('chips').appendChild(b);
});

$('yr').textContent = new Date().getFullYear();
$('form').addEventListener('submit', e => {
  e.preventDefault();
  search($('q').value.trim());
});

function setStatus(msg, isError){
  const s = $('status');
  s.textContent = msg;
  s.className = 'status' + (isError ? ' err' : '');
  s.hidden = false;
}

// 1) Fetch countries
async function search(term){
  if(!term) return;
  $('grid').innerHTML = '';
  setStatus('Searching…');
  try{
    const res = await fetch(`https://restcountries.com/v3.1/name/${encodeURIComponent(term)}?fields=${FIELDS}`);
    if(res.status === 404){
      setStatus(`No country found for "${term}". Check the spelling and try again.`, true);
      return;
    }
    if(!res.ok) throw new Error(res.status);
    const list = await res.json();
    list.sort((a,b) => b.population - a.population);
    $('status').hidden = true;
    renderCards(list);
  }catch(err){
    setStatus('Could not reach the country service. Check your internet connection and try again.', true);
  }
}

// 2) Build the cards
function renderCards(list){
  $('grid').innerHTML = list.map((c,i) => {
    const langs = c.languages ? Object.values(c.languages).join(', ') : '—';
    const cur = c.currencies
      ? Object.values(c.currencies).map(x => `${x.name}${x.symbol ? ' ('+x.symbol+')' : ''}`).join(', ')
      : '—';
    const cap = (c.capital && c.capital[0]) || '—';
    return `
    <article class="card" data-i="${i}">
      <img class="flag" src="${esc(c.flags.svg || c.flags.png)}" alt="${esc(c.flags.alt || 'Flag of ' + c.name.common)}" loading="lazy">
      <div class="body">
        <h2>${esc(c.name.common)}</h2>
        <p class="official">${esc(c.name.official)}</p>
        <dl class="facts">
          <div><dt>Capital</dt><dd>${esc(cap)}</dd></div>
          <div><dt>Population</dt><dd>${nf.format(c.population)}</dd></div>
          <div><dt>Region</dt><dd>${esc(c.region || '—')}</dd></div>
          <div><dt>Area</dt><dd>${c.area ? nf.format(c.area) + ' km²' : '—'}</dd></div>
          <div class="wide"><dt>Languages</dt><dd>${esc(langs)}</dd></div>
          <div class="wide"><dt>Currency</dt><dd>${esc(cur)}</dd></div>
        </dl>
        <button class="more" aria-expanded="false">More details: weather</button>
        <div class="weather" hidden></div>
      </div>
    </article>`;
  }).join('');

  // 3) Connect each "More details" button
  document.querySelectorAll('.card').forEach(card => {
    const c = list[card.dataset.i];
    const btn = card.querySelector('.more');
    const box = card.querySelector('.weather');
    let loaded = false;

    btn.addEventListener('click', async () => {
      const isOpen = btn.getAttribute('aria-expanded') === 'true';

      if(isOpen){                       // close panel
        box.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        btn.textContent = 'More details: weather';
        return;
      }

      box.hidden = false;               // open panel
      btn.setAttribute('aria-expanded', 'true');
      btn.textContent = 'Hide weather';
      if(loaded) return;                // already fetched once

      box.innerHTML = '<div class="skeleton"></div>';
      btn.disabled = true;
      try{
        box.innerHTML = await weatherHTML(c);
        loaded = true;
      }catch(e){
        box.innerHTML = '<p class="wx-desc">Weather is unavailable right now. Close this panel and try again.</p>';
      }
      btn.disabled = false;
    });
  });
}

// 4) Fetch weather for the capital (Open-Meteo, no API key needed)
async function weatherHTML(c){
  const ll = c.capitalInfo && c.capitalInfo.latlng;
  if(!ll) return '<p class="wx-desc">This country has no capital coordinates, so weather cannot be shown.</p>';
  const [lat, lon] = ll;

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
    + `&current=temperature_2m,apparent_temperature,relative_humidity_2m,pressure_msl,wind_speed_10m,precipitation,weather_code`
    + `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max`
    + `&timezone=auto&forecast_days=5`;

  const r = await fetch(url);
  if(!r.ok) throw new Error('weather');
  const w = await r.json();
  const k = w.current, d = w.daily;
  const [ico, desc] = wmo(k.weather_code);

  const time = iso => iso.slice(11,16);
  const weekday = iso => new Date(iso + 'T12:00').toLocaleDateString('en', {weekday:'short'});

  const forecast = d.time.map((day,i) => {
    const [di] = wmo(d.weather_code[i]);
    return `<div>${i === 0 ? 'Today' : weekday(day)}<span class="ico">${di}</span>
      <b>${Math.round(d.temperature_2m_max[i])}°</b><small>${Math.round(d.temperature_2m_min[i])}°</small></div>`;
  }).join('');

  return `
    <p class="wx-cap">Right now in ${esc(c.capital[0])}</p>
    <div class="wx-now">
      <span class="wx-ico">${ico}</span>
      <div>
        <div class="wx-temp">${Math.round(k.temperature_2m)}°C</div>
        <div class="wx-desc">${desc}, feels like ${Math.round(k.apparent_temperature)}°C</div>
      </div>
    </div>
    <div class="wx-grid">
      <div><span>Humidity</span><b>${k.relative_humidity_2m}%</b></div>
      <div><span>Wind</span><b>${k.wind_speed_10m} km/h</b></div>
      <div><span>Pressure</span><b>${Math.round(k.pressure_msl)} hPa</b></div>
      <div><span>Precipitation</span><b>${k.precipitation} mm</b></div>
      <div><span>Sunrise</span><b>${time(d.sunrise[0])}</b></div>
      <div><span>Sunset</span><b>${time(d.sunset[0])}</b></div>
      <div><span>UV index (max)</span><b>${d.uv_index_max[0]}</b></div>
      <div><span>Time zone</span><b>${esc(w.timezone_abbreviation || w.timezone)}</b></div>
    </div>
    <p class="wx-cap">5-day forecast (high / low)</p>
    <div class="days">${forecast}</div>`;
}