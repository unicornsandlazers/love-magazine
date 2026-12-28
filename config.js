// Date, doors and number of talks come from the Google Sheet once apiUrl is set; these are the preview values.
const CONFIG = {
  apiUrl: 'https://script.google.com/macros/s/AKfycbwJlNIlS75VT3EgTc0BRYvgRA7AS6fPmhUPBA9TxltVCuH2rLQDP2a-GkYfdpwyHeRw/exec',              // Apps Script web app URL. Empty = design preview with sample data.
  date: '2027-01-27',
  doors: '18:00',
  timeZone: 'Europe/Prague',  // for the countdown; same time as Brussels, Berlin or Paris
  talkSlots: 6,
};

// Seating plan in centimetre-like units, seen from above with the stage wall at y = 0.
// r = 90: a sofa seat facing right. step = which stair tread the cushion lies on.
const SECTIONS = {
  Sofa:    { note: 'Lounge seating, partly beneath the staircase.' },
  Chair:   { plural: 'Chairs', note: 'Front row, facing the main screen.' },
  Stairs:  { note: 'Raised seating with a view across the hall.' },
  Balcony: { note: 'Upper level, looking over a solid parapet.' },
  Floor:   { note: 'Closest to the stage.', overflow: true },
};
const BACK_ROW = 'Second row, beneath the balcony.';
const SEATS = [
  { section: 'Sofa', n: 1, x: 262, y: 680, r: 90 }, { section: 'Sofa', n: 2, x: 262, y: 830, r: 90 },
  { section: 'Sofa', n: 3, x: 262, y: 980, r: 90 }, { section: 'Sofa', n: 4, x: 385, y: 1135 },
  { section: 'Chair', n: 1, x: 640, y: 1130 }, { section: 'Chair', n: 2, x: 815, y: 1130 }, { section: 'Chair', n: 3, x: 990, y: 1130 },
  { section: 'Chair', n: 4, x: 640, y: 1370, note: BACK_ROW }, { section: 'Chair', n: 5, x: 815, y: 1370, note: BACK_ROW }, { section: 'Chair', n: 6, x: 990, y: 1370, note: BACK_ROW },
  { section: 'Stairs', n: 1, x: 105, y: 505, step: 1 }, { section: 'Stairs', n: 2, x: 105, y: 685, step: 3 },
  { section: 'Stairs', n: 3, x: 105, y: 865, step: 5 }, { section: 'Stairs', n: 4, x: 105, y: 1045, step: 7 },
  { section: 'Balcony', n: 1, x: 425, y: 1420 }, { section: 'Balcony', n: 2, x: 605, y: 1420 }, { section: 'Balcony', n: 3, x: 785, y: 1420 }, { section: 'Balcony', n: 4, x: 965, y: 1420 },
  { section: 'Floor', n: 1, x: 600, y: 590 }, { section: 'Floor', n: 2, x: 785, y: 590 }, { section: 'Floor', n: 3, x: 600, y: 795 }, { section: 'Floor', n: 4, x: 785, y: 795 },
].map(s => ({ ...s, id: `${s.section}-${s.n}` }));
