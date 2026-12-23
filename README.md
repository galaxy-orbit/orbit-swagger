# @galaxy-stack/orbit-swagger

[![npm version](https://img.shields.io/npm/v/@galaxy-stack/orbit-swagger.svg)](https://www.npmjs.com/package/@galaxy-stack/orbit-swagger)
[![docs](https://img.shields.io/badge/docs-galaxy--orbit--framework.vercel.app-blue)](https://galaxy-orbit-framework.vercel.app)

Part of the [Orbit framework](https://github.com/galaxy-orbit/packages) — a NestJS-style backend framework for [Bun](https://bun.sh).

## Installation

```bash
bun add @galaxy-stack/orbit-swagger
```
## Mô tả
Module tạo tài liệu API tự động với OpenAPI 3.0/Swagger cho Orbit.

## Tính năng chính

### 1. DocumentBuilder
Tạo cấu hình OpenAPI spec:

```typescript
import { DocumentBuilder, SwaggerModule } from '@galaxy-stack/orbit-swagger';

const config = new DocumentBuilder()
  .setTitle('My API')
  .setDescription('API Description')
  .setVersion('1.0.0')
  .addServer('http://localhost:3000')
  .addBearerAuth()
  .addTag('users', 'User operations')
  .build();
```

### 2. API Decorators

```typescript
import { 
  ApiTags, ApiOperation, ApiResponse,
  ApiParam, ApiQuery, ApiBody,
  ApiBearerAuth, ApiProperty
} from '@galaxy-stack/orbit-swagger';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
class UserController {
  @Get(':id')
  @ApiOperation({ summary: 'Get user by ID' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'User found', type: UserDto })
  @ApiResponse({ status: 404, description: 'User not found' })
  getUser(@Param('id') id: number) {}
}
```

### 3. DTO Decorators

```typescript
class CreateUserDto {
  @ApiProperty({ description: 'User name', example: 'John' })
  name!: string;

  @ApiProperty({ description: 'Email', required: false })
  email?: string;

  @ApiProperty({ enum: ['admin', 'user'], default: 'user' })
  role!: string;
}
```

### 4. Response Helpers

```typescript
@ApiOkResponse({ type: User })
@ApiCreatedResponse({ type: User })
@ApiBadRequestResponse()
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiNotFoundResponse()
```

## Cách sử dụng

```typescript
import { SwaggerModule, DocumentBuilder } from '@galaxy-stack/orbit-swagger';

const app = await BunFactory.create(AppModule);

const config = new DocumentBuilder()
  .setTitle('My API')
  .setVersion('1.0')
  .build();

const document = SwaggerModule.createDocument(app, config);
SwaggerModule.setup('api-docs', app, document);

await app.listen(3000);
// Swagger UI tại: http://localhost:3000/api-docs
// JSON spec tại: http://localhost:3000/api-docs/json
```

### Global prefix (orbit-core 0.4.0+)

If the app calls `app.setGlobalPrefix('api')`, `SwaggerModule.createDocument` prepends that prefix to every documented path automatically (pass `{ ignoreGlobalPrefix: true }` to keep bare controller paths, or `{ globalPrefix: 'v2' }` to override it). Pass `{ useGlobalPrefix: true }` to `SwaggerModule.setup` to mount the UI and JSON spec under the same prefix (`/api/api-docs`, `/api/api-docs/json`):

```typescript
app.setGlobalPrefix('api');

const document = SwaggerModule.createDocument(app, config); // paths are /api/...
SwaggerModule.setup('api-docs', app, document, { useGlobalPrefix: true });
// UI: http://localhost:3000/api/api-docs — JSON: http://localhost:3000/api/api-docs/json
```

Controller and route decorators in object form (`@Controller({ path: 'users', host: 'api.example.com' })`, `@Get({ path: 'stats', host: 'admin.example.com' })`) are read through their `path` field, so host-based routes are documented like plain routes.

> Note: `SwaggerModule.setup` detects Nest-style apps by `app.get(path, handler)` without `getRoutes()`; Orbit apps (which expose `getRoutes()` and a DI `app.get(token)` helper) always use the middleware mount.

## Exclude Endpoints

```typescript
@ApiExcludeController()  // Ẩn toàn bộ controller
class InternalController {}

@ApiExcludeEndpoint()  // Ẩn 1 endpoint
@Get('internal')
internalMethod() {}
```

## Output
Swagger UI tự động được generate với:
- Danh sách tất cả endpoints
- Request/Response schemas
- Try it out functionality
- Authentication support
