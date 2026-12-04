'use strict';
// The DNRN services offered over X-Road.
//
// Each module here becomes one X-Road REST service on ss-moj, with its own
// service code, OpenAPI description and access rights. To add a service
// (for example a birth certificate), copy one of these modules, add its data
// file in data/ and its OpenAPI file in openapi/, and list it below.

module.exports = [
  require('./identity-card'),
  require('./passport'),
  require('./criminal-record'),
];
