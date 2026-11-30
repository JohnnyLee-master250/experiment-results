// Current dashboard palette. Edit the hex values here to change all series views.
// Group by model: series identify methods. Group by task: series identify models.
const seriesPalette = {
  methods: {
    B0: '#647b98', B1: '#e46c12', B2: '#639c19', B3: '#9062e9',
    V0: '#349f3a', V1: '#e54c67', 'V1-no-arch': '#079aae',
    KL: '#306fdb', CAKE: '#079a73'
  },
  models: {
    'Astra 6.2': '#9266d2', 'Sol 6.2': '#da9f37', DeepSeek: '#68b287',
    'Astra 6': '#7255ad', 'Sol 6.1': '#bc8127'
  },
  neutral: '#647b98'
};

function methodSeriesColor(method) {
  const name = ({'Aligned KL': 'KL', CannBot: 'CAKE'})[method] || method || '';
  return seriesPalette.methods[name] || seriesPalette.methods[name.replace(/-r\d+$/, '')] || seriesPalette.neutral;
}

function modelSeriesColor(model) {
  return seriesPalette.models[model === 'Astra' ? 'Astra 6' : model] || seriesPalette.neutral;
}
