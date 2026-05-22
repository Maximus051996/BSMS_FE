import React from 'react';
import { useAuth } from '../hooks/useAuth';
import { BarChart3, Users, BookOpen, TrendingUp } from 'lucide-react';
import '../styles/dashboard.css';

const Dashboard: React.FC = () => {
  const { user } = useAuth();

  const stats = [
    {
      title: 'Total Students',
      value: '1,234',
      change: '+12%',
      icon: Users,
      color: 'blue',
    },
    {
      title: 'Active Courses',
      value: '45',
      change: '+5%',
      icon: BookOpen,
      color: 'green',
    },
    {
      title: 'Total Revenue',
      value: '$12,450',
      change: '+23%',
      icon: TrendingUp,
      color: 'purple',
    },
    {
      title: 'Categories',
      value: '8',
      change: '+2',
      icon: BarChart3,
      color: 'orange',
    },
  ];

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <h1>Welcome, {user?.name}! 👋</h1>
        <p>Here's what's happening with your business today.</p>
      </div>

      <div className="stats-grid">
        {stats.map((stat, index) => {
          const IconComponent = stat.icon;
          return (
            <div key={index} className={`stat-card stat-${stat.color}`}>
              <div className="stat-icon">
                <IconComponent size={24} />
              </div>
              <div className="stat-content">
                <h3>{stat.title}</h3>
                <div className="stat-value">{stat.value}</div>
                <div className="stat-change">{stat.change}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="dashboard-content">
        <div className="dashboard-section">
          <h2>Quick Actions</h2>
          <div className="quick-actions">
            <button className="action-btn">
              <Users size={20} />
              <span>Manage Students</span>
            </button>
            <button className="action-btn">
              <BookOpen size={20} />
              <span>Add Course</span>
            </button>
            <button className="action-btn">
              <BarChart3 size={20} />
              <span>View Reports</span>
            </button>
          </div>
        </div>

        <div className="dashboard-section">
          <h2>Recent Activity</h2>
          <div className="activity-list">
            <div className="activity-item">
              <div className="activity-dot"></div>
              <div className="activity-text">
                <p className="activity-title">New student enrolled</p>
                <p className="activity-time">2 hours ago</p>
              </div>
            </div>
            <div className="activity-item">
              <div className="activity-dot"></div>
              <div className="activity-text">
                <p className="activity-title">Course updated successfully</p>
                <p className="activity-time">4 hours ago</p>
              </div>
            </div>
            <div className="activity-item">
              <div className="activity-dot"></div>
              <div className="activity-text">
                <p className="activity-title">New category added</p>
                <p className="activity-time">1 day ago</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
