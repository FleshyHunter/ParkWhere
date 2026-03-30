import { useState, useEffect } from 'react'
import UserList from './pages/UserList'
import UserForm from './pages/UserForm'
import AuthPanel from './pages/AuthPanel'
import CarparkPanel from './pages/CarparkPanel'

function App() {
  const [currentPage, setCurrentPage] = useState('list')
  const [editUserId, setEditUserId] = useState(null)

  // Simple routing based on hash
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.slice(1)
      if (hash.startsWith('edit/')) {
        const userId = hash.split('/')[1]
        setEditUserId(userId)
        setCurrentPage('edit')
      } else if (hash === 'carpark') {
        setCurrentPage('carpark')
      } else if (hash === 'auth') {
        setCurrentPage('auth')
      } else if (hash === 'create') {
        setCurrentPage('create')
      } else {
        setCurrentPage('list')
      }
    }

    window.addEventListener('hashchange', handleHashChange)
    handleHashChange() // Initial load

    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const navigateToList = () => {
    window.location.hash = ''
    setCurrentPage('list')
    setEditUserId(null)
  }

  return (
    <div className="d-flex flex-column min-vh-100">
      <nav className="navbar navbar-expand-lg navbar-dark bg-primary bg-gradient shadow-sm">
        <div className="container-fluid">
          <a className="navbar-brand fw-bold" href="#" onClick={(e) => { e.preventDefault(); navigateToList(); }}>
            <i className="bi bi-car-front-fill me-2"></i>
            Carpark User Management
          </a>
          <button className="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#navbarNav" aria-controls="navbarNav" aria-expanded="false" aria-label="Toggle navigation">
            <span className="navbar-toggler-icon"></span>
          </button>
          <div className="collapse navbar-collapse" id="navbarNav">
            <ul className="navbar-nav ms-auto">
              <li className="nav-item">
                <a className={`nav-link ${currentPage === 'list' ? 'active' : ''}`} href="#">
                  <i className="bi bi-people-fill me-1"></i>
                  Users
                </a>
              </li>
              <li className="nav-item">
                <a className={`nav-link ${currentPage === 'create' ? 'active' : ''}`} href="#create">
                  <i className="bi bi-person-plus-fill me-1"></i>
                  Create User
                </a>
              </li>
              <li className="nav-item">
                <a className={`nav-link ${currentPage === 'auth' ? 'active' : ''}`} href="#auth">
                  <i className="bi bi-shield-lock-fill me-1"></i>
                  Auth APIs
                </a>
              </li>
              <li className="nav-item">
                <a className={`nav-link ${currentPage === 'carpark' ? 'active' : ''}`} href="#carpark">
                  <i className="bi bi-p-square-fill me-1"></i>
                  Carpark APIs
                </a>
              </li>
            </ul>
          </div>
        </div>
      </nav>

      <main className="flex-grow-1 bg-light">
        {currentPage === 'list' && <UserList />}
        {currentPage === 'auth' && <AuthPanel />}
        {currentPage === 'carpark' && <CarparkPanel />}
        {currentPage === 'create' && (
          <UserForm 
            onSuccess={navigateToList}
            onCancel={navigateToList}
          />
        )}
        {currentPage === 'edit' && (
          <UserForm 
            userId={editUserId}
            onSuccess={navigateToList}
            onCancel={navigateToList}
          />
        )}
      </main>

      <footer className="bg-dark text-white text-center py-3 mt-auto">
        <p className="mb-0">&copy; 2026 Carpark Management System</p>
      </footer>
    </div>
  )
}

export default App
