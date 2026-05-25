import { createTheme } from '@mui/material/styles';

export const muiTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: {
      main: '#e8a830',
      light: '#f0b840',
      dark: '#c08518',
    },
    background: {
      paper: '#1a1a1a',
      default: '#0f0f0f',
    },
    text: {
      primary: '#f0b840',
      secondary: '#999',
    },
  },
  typography: {
    fontFamily: '"Segoe UI", Tahoma, Geneva, Verdana, sans-serif',
  },
  components: {
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: 'rgba(26, 26, 26, 0.8)',
          borderRadius: '18px',
          border: '2px solid #e8a830',
          '& fieldset': {
            border: 'none',
          },
          '&:hover fieldset': {
            border: 'none',
          },
          '&.Mui-focused fieldset': {
            border: 'none',
          },
          '&.Mui-focused': {
            boxShadow: '0 0 0 3px rgba(240, 184, 64, 0.2)',
          },
        },
        input: {
          color: '#f0b840',
          fontWeight: 600,
          fontSize: '14px',
          padding: '10px 14px',
          '&::placeholder': {
            color: '#999',
            opacity: 0.7,
          },
        },
      },
    },
    MuiPickersDay: {
      styleOverrides: {
        root: {
          color: '#ccc',
          '&:hover': {
            backgroundColor: 'rgba(232, 168, 48, 0.2)',
          },
          '&.Mui-selected': {
            backgroundColor: '#e8a830',
            color: '#1a1a1a',
            fontWeight: 700,
            '&:hover': {
              backgroundColor: '#f0b840',
            },
          },
        },
      },
    },
    MuiPickersCalendarHeader: {
      styleOverrides: {
        root: {
          backgroundColor: '#2d2d2d',
          color: '#f0b840',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundColor: '#1a1a1a',
          backgroundImage: 'none',
        },
      },
    },
  },
});
