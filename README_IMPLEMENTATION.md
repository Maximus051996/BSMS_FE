# BSMS - Billing And Stock Management System

A modern React application for managing business school operations, courses, and categories.

## 🚀 Features

### Authentication & Security
- **Login Page**: Beautiful, responsive login interface with email and password validation
- **Registration Page**: Complete registration form with password strength indicator
- **Form Validation**: Zod-based schema validation for all forms
- **Protected Routes**: Dashboard and category pages are protected by authentication
- **OAuth2 & PASETO Ready**: Architecture prepared for OAuth2 and PASETO authentication mechanisms

### Dashboard
- **Welcome Section**: Personalized greeting with user information
- **Statistics Cards**: Display key metrics (Total Students, Active Courses, Revenue, Categories)
- **Quick Actions**: Buttons for common operations (Manage Students, Add Course, View Reports)
- **Activity Feed**: Recent activity updates and notifications

### Categories Management
- **Category Grid**: Display categories in an attractive card layout
- **Add Categories**: Form to add new categories with descriptions
- **Search Functionality**: Filter categories by name or description
- **Color Coding**: Different colors for visual distinction
- **Actions**: Edit and delete buttons for category management

### UI/UX
- **Modern Design**: Gradient backgrounds, smooth animations, and intuitive layouts
- **Responsive Layout**: Mobile-friendly design that works on all screen sizes
- **Attractive Navigation**: Sticky navbar with user profile and logout option
- **Professional Footer**: Complete footer with links and social icons
- **Dark Theme Support**: Prepared for dark mode implementation

## 📋 Project Structure

```
src/
├── components/          # Reusable React components
│   ├── Navbar.tsx      # Navigation bar with user profile
│   ├── Footer.tsx      # Footer with links and social media
│   └── ProtectedRoute.tsx # Route protection wrapper
├── pages/              # Page components
│   ├── Login.tsx       # Login page
│   ├── Register.tsx    # Registration page
│   ├── Dashboard.tsx   # Dashboard page
│   └── Categories.tsx  # Categories management page
├── context/            # React context and state management
│   ├── AuthContext.tsx # Authentication provider
│   └── AuthContextDef.ts # Auth context definitions
├── hooks/              # Custom React hooks
│   └── useAuth.ts      # Authentication hook
├── services/           # API services (ready for implementation)
├── utils/              # Utility functions
│   └── validation.ts   # Zod validation schemas
├── styles/             # CSS styles
│   ├── global.css      # Global styles
│   ├── auth.css        # Authentication pages styles
│   ├── navbar.css      # Navbar styles
│   ├── footer.css      # Footer styles
│   ├── dashboard.css   # Dashboard styles
│   └── categories.css  # Categories page styles
└── App.tsx            # Main application component
```

## 🔧 Installation & Setup

### Prerequisites
- Node.js 18+
- npm or yarn

### Getting Started

1. **Install dependencies**:
```bash
npm install
```

2. **Start development server**:
```bash
npm run dev
```

The application will open at `http://localhost:5173` (or next available port)

3. **Build for production**:
```bash
npm run build
```

4. **Preview production build**:
```bash
npm run preview
```

## 🔐 Authentication Flow

### Current Status
- Project structure is ready for OAuth2 and PASETO implementation
- Form validation is implemented with Zod
- Auth context is set up for state management
- Protected routes are configured

### Next Steps for Full Implementation
1. **Backend API Setup**:
   - Create `/api/auth/login` endpoint
   - Create `/api/auth/register` endpoint
   - Implement OAuth2 provider integration
   - Implement PASETO token generation and validation

2. **Frontend Implementation**:
   - Update AuthContext to handle OAuth2 flow
   - Implement PASETO token storage and management
   - Add token refresh logic
   - Implement token-based request interceptors in Axios

3. **Security Measures**:
   - Add CSRF protection
   - Implement rate limiting
   - Add password reset functionality
   - Implement two-factor authentication (2FA)

## 📋 Validation Rules

### Login Validation
- Email: Required, must be valid email format
- Password: Minimum 6 characters

### Registration Validation
- Name: 2-50 characters
- Email: Required, must be valid email format
- Password: Minimum 8 characters
  - Must contain at least one uppercase letter
  - Must contain at least one lowercase letter
  - Must contain at least one number
- Confirm Password: Must match password field

## 🎨 Styling

### Colors
- Primary: `#2D8CFF` (Blue)
- Primary Light: `#64C8FF` (Light Blue)
- Secondary: `#F39C12` (Orange)
- Success: `#27AE60` (Green)
- Danger: `#E74C3C` (Red)
- Text Primary: `#1A1A1A` (Dark)
- Text Secondary: `#666666` (Gray)

### Components
- Smooth animations and transitions
- Gradient backgrounds for visual appeal
- Box shadows for depth
- Responsive grid layouts

## 🚀 Deployment

### Build for Production
```bash
npm run build
```

The production-ready files will be in the `dist/` directory.

### Deploy to Hosting
The built application can be deployed to any static hosting service:
- Vercel
- Netlify
- GitHub Pages
- Firebase Hosting
- AWS S3 + CloudFront

## 📡 API Integration

When integrating with a backend:

### Mock API Responses

**Login Response:**
```json
{
  "id": "123",
  "email": "user@example.com",
  "name": "John Doe",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Register Response:**
```json
{
  "id": "124",
  "email": "newuser@example.com",
  "name": "Jane Doe",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

## 🔄 State Management

- **AuthContext**: Manages user authentication state
- **localStorage**: Stores user session data
- **React Query** (optional): Can be added for server state management

## 🧪 Testing

To add testing:
1. Install testing libraries: `npm install --save-dev @testing-library/react @testing-library/jest-dom@vitejs/plugin-react`
2. Create test files in `src/__tests__/` directory
3. Run tests: `npm run test`

## 📚 Dependencies

- **react**: UI framework
- **react-router-dom**: Routing
- **axios**: HTTP client
- **zod**: Schema validation
- **react-hook-form**: Form state management
- **@hookform/resolvers**: Zod resolver for react-hook-form
- **lucide-react**: Icon library
- **vite**: Build tool

## 🤝 Contributing

Contributions are welcome! Please follow the existing code style and create pull requests for new features or bug fixes.

## 📝 License

This project is licensed under the MIT License.

## 🆘 Support

For support, please create an issue on the project repository or contact the development team.

## 🎯 Roadmap

- [ ] Complete OAuth2 integration
- [ ] PASETO token implementation
- [ ] Advanced dashboard analytics
- [ ] Student management module
- [ ] Course management module
- [ ] Enrollment tracking
- [ ] Report generation
- [ ] Email notifications
- [ ] Dark mode UI
- [ ] Mobile app (React Native)

## 🔐 Security Notes

- Never store sensitive information in localStorage
- Always validate user input on the backend
- Use HTTPS in production
- Implement proper CORS policies
- Regular security audits recommended

---

**Last Updated**: May 2026
**Version**: 1.0.0
