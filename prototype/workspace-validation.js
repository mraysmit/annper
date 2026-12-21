'use strict';

// The file:// demo loads a classic script. Node consumes the same function directly.
const annperValidation = Object.freeze({
  validate(fields, values) {
    const problems = [];
    for (const field of fields) {
      const value = values[field.id];
      const add = (code, message) => problems.push({ field: field.id, code, message, severity: 'error' });

      if (value === '' || value === null || value === undefined) {
        if (field.required) add('REQUIRED', `${field.label} is required.`);
        continue;
      }

      if (['number', 'currency', 'percentage'].includes(field.type)) {
        const number = Number(value);
        if (!Number.isFinite(number)) {
          add('NOT_A_NUMBER', `${field.label} must be a finite number.`);
          continue;
        }
        if (field.integer && !Number.isInteger(number)) add('NOT_WHOLE', `${field.label} must be a whole number.`);
        if (field.min !== undefined && number < field.min) add('BELOW_MINIMUM', `${field.label} must be at least ${field.min}.`);
        if (field.max !== undefined && number > field.max) add('ABOVE_MAXIMUM', `${field.label} must not exceed ${field.max}.`);
      }
      if (field.format === 'email' && !/^\S+@\S+\.\S+$/.test(String(value))) add('BAD_EMAIL', `${field.label} must be a valid email address.`);
      if (field.maxLength && String(value).length > field.maxLength) add('TOO_LONG', `${field.label} must be ${field.maxLength} characters or fewer.`);
      if (field.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) add('BAD_DATE', `${field.label} must be a valid date.`);
    }
    return problems;
  },
});

if (typeof module === 'object' && module.exports) module.exports = annperValidation;
