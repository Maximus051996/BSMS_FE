# Mock Authentication Setup

To enable mock authentication for testing without a backend, you can use this configuration:

## Method 1: Environment Variables

Create a `.env` file in the project root:

```
VITE_API_URL=http://localhost:3000
VITE_MOCK_AUTH=true
```

## Method 2: Update AuthContext.tsx

Replace the fetch calls with mock data:

```typescript
const login = async (email: string, password: string) => {
  setIsLoading(true);
  try {
    // Mock authentication - replace with real API call
    await new Promise(resolve => setTimeout(resolve, 1000)); // Simulate API delay
    
    const userData = {
      id: 'user_' + Math.random().toString(36).substr(2, 9),
      email: email,
      name: email.split('@')[0],
      token: 'mock_token_' + Date.now(),
    };

    setUser(userData);
    localStorage.setItem('bsms_user', JSON.stringify(userData));
  } finally {
    setIsLoading(false);
  }
};
```

## Test Credentials

Use any email for demo purposes:
- Email: `test@example.com`
- Password: `password123`

## Accessing Dashboard

After login, you'll be redirected to the dashboard at `/dashboard`.

## Expected Dashboard Features

1. **Stats Overview**: Shows key metrics
2. **Quick Actions**: Buttons for common tasks
3. **Activity Feed**: Recent activity updates
4. **Navigation**: Top navbar with user profile
5. **Footer**: Links and social media

## Categories Page

Access via the navigation menu:
- `/categories` - View and manage categories
- Add new categories with the "+ Add Category" button
- Search and filter categories
- Delete categories from the page
