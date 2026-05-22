import React, { useState } from 'react';
import { Plus, Edit2, Trash2, Search } from 'lucide-react';
import '../styles/categories.css';

interface Category {
  id: string;
  name: string;
  description: string;
  color: string;
  count: number;
}

const Categories: React.FC = () => {
  const [categories, setCategories] = useState<Category[]>([
    {
      id: '1',
      name: 'Business Management',
      description: 'Courses related to business management and administration',
      color: 'blue',
      count: 12,
    },
    {
      id: '2',
      name: 'Finance',
      description: 'Financial management and accounting courses',
      color: 'green',
      count: 8,
    },
    {
      id: '3',
      name: 'Marketing',
      description: 'Digital and traditional marketing courses',
      color: 'orange',
      count: 15,
    },
    {
      id: '4',
      name: 'Human Resources',
      description: 'HR and organizational development courses',
      color: 'purple',
      count: 6,
    },
  ]);

  const [searchTerm, setSearchTerm] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [newCategory, setNewCategory] = useState({ name: '', description: '' });

  const filteredCategories = categories.filter(cat =>
    cat.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    cat.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleAddCategory = () => {
    if (newCategory.name.trim()) {
      const category: Category = {
        id: Date.now().toString(),
        name: newCategory.name,
        description: newCategory.description,
        color: ['blue', 'green', 'orange', 'purple'][Math.floor(Math.random() * 4)],
        count: 0,
      };
      setCategories([...categories, category]);
      setNewCategory({ name: '', description: '' });
      setShowForm(false);
    }
  };

  const handleDeleteCategory = (id: string) => {
    setCategories(categories.filter(cat => cat.id !== id));
  };

  return (
    <div className="categories">
      <div className="categories-header">
        <div>
          <h1>Categories</h1>
          <p>Manage your course categories</p>
        </div>
        <button
          className="btn-add"
          onClick={() => setShowForm(!showForm)}
        >
          <Plus size={20} />
          <span>Add Category</span>
        </button>
      </div>

      {showForm && (
        <div className="add-category-form">
          <input
            type="text"
            placeholder="Category name"
            value={newCategory.name}
            onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })}
          />
          <textarea
            placeholder="Category description"
            value={newCategory.description}
            onChange={(e) => setNewCategory({ ...newCategory, description: e.target.value })}
          />
          <div className="form-actions">
            <button className="btn-save" onClick={handleAddCategory}>
              Save Category
            </button>
            <button className="btn-cancel" onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="search-bar">
        <Search size={20} />
        <input
          type="text"
          placeholder="Search categories..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="categories-grid">
        {filteredCategories.length > 0 ? (
          filteredCategories.map((category) => (
            <div key={category.id} className={`category-card category-${category.color}`}>
              <div className="category-header-card">
                <h3>{category.name}</h3>
                <div className="category-actions">
                  <button className="action-btn edit" title="Edit">
                    <Edit2 size={18} />
                  </button>
                  <button
                    className="action-btn delete"
                    title="Delete"
                    onClick={() => handleDeleteCategory(category.id)}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
              <p className="category-description">{category.description}</p>
              <div className="category-footer">
                <span className="course-count">{category.count} Courses</span>
              </div>
            </div>
          ))
        ) : (
          <div className="no-categories">
            <p>No categories found</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Categories;
