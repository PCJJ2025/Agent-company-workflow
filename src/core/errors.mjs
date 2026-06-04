export class AppError extends Error {
  constructor(message, { code = "APP_ERROR", statusCode = 500, details = null } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Bad request", details = null) {
    super(message, { code: "BAD_REQUEST", statusCode: 400, details });
  }
}

export class ValidationError extends AppError {
  constructor(message = "Request validation failed", details = []) {
    super(message, { code: "VALIDATION_ERROR", statusCode: 400, details });
  }
}

export class AuthenticationError extends AppError {
  constructor(message = "Authentication required", { code = "AUTH_REQUIRED", statusCode = 401, details = null } = {}) {
    super(message, { code, statusCode, details });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict", details = null) {
    super(message, { code: "CONFLICT", statusCode: 409, details });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found", details = null) {
    super(message, { code: "NOT_FOUND", statusCode: 404, details });
  }
}

export function toErrorResponse(error) {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      body: {
        error: {
          code: error.code,
          message: error.message,
          details: error.details
        }
      }
    };
  }

  return {
    statusCode: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error",
        details: null
      }
    }
  };
}
