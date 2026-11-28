import { createCampusApp } from './app.js';

const PORT = Number(process.env.PORT || 3001);
const instance = createCampusApp();

instance.server.listen(PORT, () => {
  console.log(`Campus Lost & Found server listening on http://localhost:${PORT}`);
});
