const cds = require('@sap/cds');

function getDbEntities(db) {
  if (typeof cds.entities === 'function') {
    return cds.entities('campusassist.db');
  }
  const model = (db && db.model) || cds.model;
  return cds.linked(model).entities('campusassist.db');
}

module.exports = { getDbEntities };
