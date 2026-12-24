// The workout types. Add one by adding a line; nothing else needs to change.
//   one, many  how it reads in a sentence
//   eg         examples for the name, which is how people say more about a broad type
//   shape      circle: distance and endurance, square: strength, half: calm, diamond: the rest
//   fields     what can be added besides date, minutes, name and note. All of it is optional.
export const TYPES = [
  { id: 'run', name: 'Run', one: 'a run', many: 'runs', shape: 'circle', fields: ['km', 'route', 'walk', 'pain'], eg: 'Easy run, intervals' },
  { id: 'gym', name: 'Gym', one: 'a gym session', many: 'gym sessions', shape: 'square', fields: ['sets'], eg: 'Push, pull, legs' },
  { id: 'crossfit', name: 'CrossFit', one: 'a CrossFit session', many: 'CrossFit sessions', shape: 'square', fields: ['sets'], eg: 'Name of the workout' },
  { id: 'bike', name: 'Bike ride', one: 'a bike ride', many: 'bike rides', shape: 'circle', fields: ['km', 'route'], eg: 'Road, spinning, mountain bike' },
  { id: 'walk', name: 'Walk', one: 'a walk', many: 'walks', shape: 'circle', fields: ['km', 'route'], eg: 'Morning walk' },
  { id: 'hike', name: 'Hike', one: 'a hike', many: 'hikes', shape: 'circle', fields: ['km', 'route'], eg: 'Where you went' },
  { id: 'swim', name: 'Swim', one: 'a swim', many: 'swims', shape: 'circle', fields: ['km'], eg: 'Pool, open water' },
  { id: 'row', name: 'Rowing', one: 'a rowing session', many: 'rowing sessions', shape: 'circle', fields: ['km'], eg: 'Machine, boat, kayak' },
  { id: 'yoga', name: 'Yoga', one: 'a yoga session', many: 'yoga sessions', shape: 'half', fields: [], eg: 'Vinyasa, yin' },
  { id: 'pilates', name: 'Pilates', one: 'a Pilates session', many: 'Pilates sessions', shape: 'half', fields: [], eg: 'Mat, reformer' },
  { id: 'mobility', name: 'Mobility', one: 'a mobility session', many: 'mobility sessions', shape: 'half', fields: [], eg: 'Stretching, foam rolling' },
  { id: 'hiit', name: 'HIIT or class', one: 'a HIIT session or class', many: 'HIIT sessions and classes', shape: 'diamond', fields: [], eg: 'Circuit, dance, step' },
  { id: 'climbing', name: 'Climbing', one: 'a climbing session', many: 'climbing sessions', shape: 'diamond', fields: [], eg: 'Bouldering, top rope' },
  { id: 'racket', name: 'Racket sport', one: 'a racket sport session', many: 'racket sport sessions', shape: 'diamond', fields: [], eg: 'Padel, tennis, badminton' },
  { id: 'team', name: 'Team sport', one: 'a team sport session', many: 'team sport sessions', shape: 'diamond', fields: [], eg: 'Football, handball, basketball' },
  { id: 'combat', name: 'Martial arts', one: 'a martial arts session', many: 'martial arts sessions', shape: 'diamond', fields: [], eg: 'Boxing, judo, karate' },
  { id: 'ski', name: 'Skiing', one: 'a day of skiing', many: 'days of skiing', shape: 'diamond', fields: ['km'], eg: 'Cross-country, downhill' },
  { id: 'other', name: 'Other', one: 'a session', many: 'other sessions', shape: 'diamond', fields: ['km'], eg: 'What was it?' },
];
export const typeOf = kind => TYPES.find(t => t.id === kind) || TYPES.at(-1);
export const has = (kind, field) => typeOf(kind).fields.includes(field);
export const count = (n, kind) => `${n} ${n === 1 ? typeOf(kind).one.replace(/^an? /, '') : typeOf(kind).many}`;
