# Guía de Nomenclatura Estándar — TypeScript & Node.js

Este documento define las convenciones de nombres para código, archivos y carpetas en proyectos de **TypeScript con Node.js**, alineadas con las recomendaciones oficiales de TypeScript y `@typescript-eslint/naming-convention`.

---

## 1. Convenciones en el Código

| Elemento                    | Convención            | Ejemplo                                                              | Reglas y Notas                                                                 |
| :-------------------------- | :-------------------- | :------------------------------------------------------------------- | :----------------------------------------------------------------------------- |
| **Variables y funciones**   | `camelCase`           | `const tokenExpiry = 3600;` `function validateToken() {}`            | Nombres descriptivos. Evitar abreviaturas ambiguas (`usr`, `pwd`).             |
| **Constantes globales**     | `UPPER_SNAKE_CASE`    | `const MAX_LOGIN_ATTEMPTS = 5;` `const JWT_ALGORITHM = 'RS256';`     | Solo para valores primitivos o configuraciones estáticas a nivel de módulo.    |
| **Clases**                  | `PascalCase`          | `class AuthService {}`                                               | Sustantivos en singular que representen la responsabilidad o entidad.          |
| **Interfaces y Types**      | `PascalCase`          | `interface AuthPayload {}` `type TokenType = 'access' \| 'refresh';` | **No** usar el prefijo `I` (evitar `IAuthPayload`).                            |
| **Propiedades y métodos**   | `camelCase`           | `payload.userId` `authService.login()`                               | Aplica igual en clases, objetos literales e interfaces.                        |
| **Enums y miembros**        | `PascalCase`          | `enum AuthRole { Admin = 'ADMIN', Guest = 'GUEST' }`                 | Preferir uniones de tipos literales o `as const` cuando sea posible.           |
| **Genéricos (Type Params)** | `PascalCase`          | `T`, `TResponse`, `TPayload`                                         | Usar `T` para un único parámetro; usar prefijo `T` si hay múltiples.           |
| **Booleanos**               | `camelCase` + prefijo | `isAuthenticated`, `hasAccess`, `canRefresh`                         | Iniciar con verbos auxiliares (`is`, `has`, `can`, `should`).                  |
| **Miembros privados**       | `camelCase`           | `private readonly tokenSecret: string;`                              | Usar modificadores de acceso de TS (`private`) o `#campo`, sin guion bajo `_`. |

---

## 2. Estructura de Carpetas y Archivos

Para evitar conflictos entre sistemas de archivos insensibles a mayúsculas (macOS/Windows) y sensibles a mayúsculas (Linux/Docker), **todos los archivos y directorios deben escribirse en minúsculas usando `kebab-case`**.

### Convención `<nombre>.<rol>.ts`

Los archivos deben reflejar claramente su responsabilidad mediante un sufijo estándar separado por punto:

* **Servicios:** `auth.service.ts`, `user.service.ts`
* **Controladores / Handlers:** `auth.controller.ts`, `user.controller.ts`
* **DTOs y Esquemas de validación:** `login.dto.ts`, `register-user.schema.ts`
* **Middlewares / Guards:** `verify-token.middleware.ts`, `role.guard.ts`
* **Repositorios / Modelos:** `user.repository.ts`, `session.model.ts`
* **Tipos e Interfaces:** `auth.types.ts`, `express.d.ts`
* **Configuración y Constantes:** `jwt.config.ts`, `auth.constants.ts`
* **Utilidades / Helpers:** `password-hash.util.ts`
* **Pruebas:** `auth.service.spec.ts` o `auth.service.test.ts`

### Ejemplo de árbol de directorios

```text
src/
├── config/
│   └── jwt.config.ts
├── modules/
│   └── auth/
│       ├── dto/
│       │   └── login.dto.ts
│       ├── auth.constants.ts
│       ├── auth.controller.ts
│       ├── auth.service.ts
│       ├── auth.service.spec.ts
│       └── auth.types.ts
└── shared/
    ├── middlewares/
    │   └── verify-token.middleware.ts
    └── utils/
        └── password-hash.util.ts
```

---

## 3. Ejemplo de Implementación

```typescript
// src/modules/auth/auth.service.ts
import type { LoginDto } from './dto/login.dto.js';
import type { AuthTokens, JwtPayload } from './auth.types.js';

const DEFAULT_TOKEN_EXPIRY_SECONDS = 3600;

export enum AuthProvider {
  Local = 'LOCAL',
  Github = 'GITHUB',
}

export interface AuthSession {
  sessionId: string;
  userId: string;
  provider: AuthProvider;
  isRevoked: boolean;
}

export class AuthService {
  private readonly activeSessions: Map<string, AuthSession> = new Map();

  public async authenticate(credentials: LoginDto): Promise<AuthTokens> {
    const isValidUser = await this.verifyCredentials(
      credentials.email,
      credentials.password,
    );

    if (!isValidUser) {
      throw new Error('Invalid credentials');
    }

    return this.generateTokens({
      sub: credentials.email,
      expiresIn: DEFAULT_TOKEN_EXPIRY_SECONDS,
    });
  }

  private async verifyCredentials(
    email: string,
    password: string,
  ): Promise<boolean> {
    return Boolean(email && password);
  }

  private generateTokens(payload: JwtPayload): AuthTokens {
    return {
      accessToken: `token_${payload.sub}_${payload.expiresIn}`,
      refreshToken: crypto.randomUUID(),
    };
  }
}
```
