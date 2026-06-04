import { ValidationError } from "./errors.mjs";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function pushError(errors, path, message) {
  errors.push({ path, message });
}

function validateEnum(value, schema, path, errors) {
  if (schema.enum && !schema.enum.includes(value)) {
    pushError(errors, path, `must be one of: ${schema.enum.join(", ")}`);
  }
}

function validateValue(value, schema, path, errors) {
  if (value === undefined) {
    if (schema.required) {
      pushError(errors, path, "is required");
    }
    return;
  }

  if (value === null) {
    if (!schema.nullable) {
      pushError(errors, path, "cannot be null");
    }
    return;
  }

  switch (schema.type) {
    case "string": {
      if (typeof value !== "string") {
        pushError(errors, path, "must be a string");
        return;
      }
      if (schema.minLength !== undefined && value.length < schema.minLength) {
        pushError(errors, path, `must be at least ${schema.minLength} characters`);
      }
      if (schema.maxLength !== undefined && value.length > schema.maxLength) {
        pushError(errors, path, `must be at most ${schema.maxLength} characters`);
      }
      validateEnum(value, schema, path, errors);
      return;
    }
    case "number": {
      if (typeof value !== "number" || Number.isNaN(value)) {
        pushError(errors, path, "must be a valid number");
        return;
      }
      if (schema.integer && !Number.isInteger(value)) {
        pushError(errors, path, "must be an integer");
      }
      if (schema.min !== undefined && value < schema.min) {
        pushError(errors, path, `must be >= ${schema.min}`);
      }
      if (schema.max !== undefined && value > schema.max) {
        pushError(errors, path, `must be <= ${schema.max}`);
      }
      return;
    }
    case "boolean": {
      if (typeof value !== "boolean") {
        pushError(errors, path, "must be a boolean");
      }
      return;
    }
    case "array": {
      if (!Array.isArray(value)) {
        pushError(errors, path, "must be an array");
        return;
      }
      if (schema.minItems !== undefined && value.length < schema.minItems) {
        pushError(errors, path, `must contain at least ${schema.minItems} items`);
      }
      if (schema.items) {
        value.forEach((item, index) => {
          validateValue(item, schema.items, `${path}[${index}]`, errors);
        });
      }
      return;
    }
    case "object": {
      if (!isPlainObject(value)) {
        pushError(errors, path, "must be an object");
        return;
      }
      const properties = schema.properties || {};
      for (const [key, propertySchema] of Object.entries(properties)) {
        validateValue(value[key], propertySchema, `${path}.${key}`, errors);
      }
      if (schema.additionalProperties === false) {
        for (const key of Object.keys(value)) {
          if (!(key in properties)) {
            pushError(errors, `${path}.${key}`, "is not allowed");
          }
        }
      }
      return;
    }
    default: {
      pushError(errors, path, `has unsupported schema type: ${schema.type}`);
    }
  }
}

export function validateSchema(value, schema, path = "value") {
  const errors = [];
  validateValue(value, schema, path, errors);
  if (errors.length > 0) {
    throw new ValidationError("Request validation failed", errors);
  }
}
