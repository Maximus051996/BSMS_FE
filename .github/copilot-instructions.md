# SMS React Application Development Guide

This workspace is configured for SMS React application development using TypeScript and Vite.

## Project Overview
- **Name:** SMS
- **Type:** React Application
- **Build Tool:** Vite
- **Language:** TypeScript
- **Node Version:** 18+

## Getting Started

### Development
```bash
npm run dev
```
Starts a local development server at http://localhost:5173

### Build
```bash
npm run build
```
Creates an optimized production build

### Preview
```bash
npm run preview
```
Previews the production build locally

## Project Structure
```
SMS/
├── src/
│   ├── components/      # Reusable React components
│   ├── App.tsx         # Main App component
│   ├── App.css         # App styles
│   ├── main.tsx        # Application entry point
│   └── index.css       # Global styles
├── public/             # Static assets
├── index.html          # HTML template
├── package.json        # Project dependencies
├── vite.config.ts      # Vite configuration
├── tsconfig.json       # TypeScript configuration
└── README.md           # Project documentation
```

## Configuration Files
- **tsconfig.json** - TypeScript compiler options
- **vite.config.ts** - Vite bundler configuration
- **package.json** - Project metadata and dependencies

## Available Scripts
- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run linting (if configured)

## Extensions Recommended
- ES7+ React/Redux/React-Native snippets
- ESLint
- Prettier

## Next Steps
1. Review the project structure in `src/`
2. Modify `src/App.tsx` to customize the application
3. Create reusable components in `src/components/`
4. Run `npm run dev` to start development

## Documentation
For more information, see:
- [Vite Documentation](https://vitejs.dev/)
- [React Documentation](https://react.dev/)
- [TypeScript Documentation](https://www.typescriptlang.org/)
