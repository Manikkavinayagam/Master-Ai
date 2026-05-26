// App.js
import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import './App.css';

const API_URL = 'http://localhost:5000/api';

function App() {
  // === AUTH STATE ===
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');

  // === CHAT STATE ===
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  // === SIDEBAR & MENU STATE ===
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [menuOpenChat, setMenuOpenChat] = useState(null);
  const [editingChat, setEditingChat] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  
  // === FILE UPLOAD STATE ===
  const [selectedFiles, setSelectedFiles] = useState([]);
  
  // === REFS ===
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const menuRef = useRef(null);
  const fileInputRef = useRef(null);

  // === EFFECTS ===

  // Check auth on load
  useEffect(() => {
    const auth = localStorage.getItem('master_auth');
    if (auth === 'true') {
      setIsAuthenticated(true);
      fetchChats();
    }
  }, []);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Focus input when ready
  useEffect(() => {
    if (isAuthenticated) {
      inputRef.current?.focus();
    }
  }, [isAuthenticated, activeChatId]);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpenChat(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Responsive sidebar
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setSidebarOpen(false);
      } else {
        setSidebarOpen(true);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // === AUTH FUNCTIONS ===

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      const res = await axios.post(`${API_URL}/login`, { password: passwordInput });
      if (res.data.success) {
        setIsAuthenticated(true);
        localStorage.setItem('master_auth', 'true');
        fetchChats();
      }
    } catch (err) {
      setLoginError('Incorrect Password. Try again.');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('master_auth');
    setIsAuthenticated(false);
    setChats([]);
    setMessages([]);
    setActiveChatId(null);
    setSelectedFiles([]);
  };

  // === CHAT FUNCTIONS ===

  const fetchChats = async () => {
    try {
      const res = await axios.get(`${API_URL}/chats`);
      if (res.data.success) setChats(res.data.chats);
    } catch (err) {
      console.error('Failed to fetch chats', err);
    }
  };

  const loadChat = async (chatId) => {
    setActiveChatId(chatId);
    setIsLoading(true);
    setMenuOpenChat(null);
    if (window.innerWidth < 768) setSidebarOpen(false);
    
    try {
      const res = await axios.get(`${API_URL}/chat/${chatId}`);
      if (res.data.success) {
        const uiMessages = res.data.messages.map((msg, idx) => ({
          id: msg._id || idx,
          text: msg.content,
          sender: msg.role === 'user' ? 'user' : 'bot',
          timestamp: msg.timestamp || new Date().toISOString(),
          files: msg.files || []
        }));
        setMessages(uiMessages);
      }
    } catch (err) {
      console.error('Failed to load chat', err);
    } finally {
      setIsLoading(false);
    }
  };

  const createNewChat = () => {
    setActiveChatId(null);
    setMessages([]);
    setInputValue('');
    setSelectedFiles([]);
    setMenuOpenChat(null);
    inputRef.current?.focus();
  };

  const clearChat = () => {
    if (window.confirm('Clear this conversation?')) {
      setMessages([]);
      inputRef.current?.focus();
    }
  };

  // === CHAT MANAGEMENT: DELETE ===
  const deleteChat = async (chatId, e) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this chat permanently?')) return;
    
    try {
      const res = await axios.delete(`${API_URL}/chat/${chatId}`);
      if (res.data.success) {
        setChats(chats.filter(c => c.chatId !== chatId));
        if (activeChatId === chatId) {
          setActiveChatId(null);
          setMessages([]);
        }
        setMenuOpenChat(null);
      }
    } catch (err) {
      console.error('Failed to delete chat', err);
      alert('Failed to delete chat');
    }
  };

  // === CHAT MANAGEMENT: RENAME ===
  const startRename = (chat, e) => {
    e.stopPropagation();
    setEditingChat(chat.chatId);
    setEditTitle(chat.title);
    setMenuOpenChat(null);
  };

  const saveRename = async (chatId, e) => {
    if (e) e.stopPropagation();
    if (!editTitle.trim()) return;
    
    try {
      const res = await axios.put(`${API_URL}/chat/${chatId}/rename`, { 
        title: editTitle.trim() 
      });
      if (res.data.success) {
        setChats(chats.map(c => 
          c.chatId === chatId ? { ...c, title: editTitle.trim() } : c
        ));
      }
    } catch (err) {
      console.error('Failed to rename chat', err);
      alert('Failed to rename chat');
    } finally {
      setEditingChat(null);
      setEditTitle('');
    }
  };

  const cancelRename = () => {
    setEditingChat(null);
    setEditTitle('');
  };

  // === FILE UPLOAD HANDLERS ===
  const handleFileSelect = (e) => {
    const newFiles = Array.from(e.target.files);
    setSelectedFiles(prev => [...prev, ...newFiles].slice(0, 5)); // Max 5 files
    e.target.value = ''; // Reset input to allow re-selecting same file
  };

  const removeFile = (index) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  // === SEND MESSAGE ===
  const sendMessage = async () => {
    if ((!inputValue.trim() && selectedFiles.length === 0) || isLoading) return;

    const userText = inputValue.trim();
    setInputValue('');
    setIsLoading(true);

    // Optimistic UI update
    const tempUserMsg = {
      id: `temp-${Date.now()}`,
      text: userText || `[Uploaded ${selectedFiles.length} file(s)]`,
      sender: 'user',
      timestamp: new Date().toISOString(),
      files: selectedFiles.map(f => ({ name: f.name, type: f.type, size: f.size }))
    };
    setMessages(prev => [...prev, tempUserMsg]);

    try {
      // Prepare conversation history
      const history = messages.map(m => ({
        role: m.sender === 'user' ? 'user' : 'assistant',
        content: m.text
      }));

      // Use FormData for file upload support
      const formData = new FormData();
      formData.append('message', userText);
      formData.append('chatId', activeChatId || '');
      formData.append('conversationHistory', JSON.stringify(history));
      
      // Append files
      selectedFiles.forEach(file => {
        formData.append('files', file);
      });

      const res = await axios.post(`${API_URL}/chat`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120000 // 2 minutes for file processing
      });

      if (res.data.success) {
        const botMsg = {
          id: res.data.messageId || Date.now(),
          text: res.data.response,
          sender: 'bot',
          timestamp: new Date().toISOString()
        };
        setMessages(prev => [...prev, botMsg]);

        // Update active chat ID if new chat was created
        if (!activeChatId && res.data.chatId) {
          setActiveChatId(res.data.chatId);
        }

        // Refresh sidebar
        fetchChats();
      }
    } catch (err) {
      console.error('Send error:', err);
      
      let errorMsg = 'Error: ';
      if (err.response?.status === 413) {
        errorMsg += 'File too large (max 10MB per file).';
      } else if (err.response?.status === 400 && err.response?.data?.error?.includes('Invalid file type')) {
        errorMsg += err.response.data.error;
      } else if (err.code === 'ERR_NETWORK') {
        errorMsg += 'Cannot connect to server. Is backend running?';
      } else if (err.code === 'ECONNABORTED') {
        errorMsg += 'Request timed out. Please try again.';
      } else if (err.response?.status === 404) {
        errorMsg += 'API endpoint not found.';
      } else if (err.response?.status === 401) {
        errorMsg += 'Authentication failed.';
      } else if (err.response?.status === 429) {
        errorMsg += 'Rate limit exceeded. Please wait.';
      } else {
        errorMsg += err.response?.data?.error || err.message || 'Please try again.';
      }

      setMessages(prev => [...prev, {
        id: `error-${Date.now()}`,
        text: errorMsg,
        sender: 'bot',
        timestamp: new Date().toISOString(),
        error: true
      }]);
    } finally {
      setIsLoading(false);
      setSelectedFiles([]); // Clear files after send
      inputRef.current?.focus();
    }
  };

  // === INPUT HANDLERS ===
  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleInputChange = (e) => {
    setInputValue(e.target.value);
    // Auto-resize textarea
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px';
  };

  const toggleSidebar = () => {
    setSidebarOpen(!sidebarOpen);
  };

  // === SUGGESTION CARDS ===
  const suggestionCards = [
    { icon: '🐍', text: 'Explain Python functions', query: 'Explain Python functions with simple examples for a beginner' },
    { icon: '⚛️', text: 'Create a React component', query: 'How do I create a React component? Explain step by step' },
    { icon: '📄', text: 'Analyze this PDF', query: 'Summarize and explain this document clearly' },
    { icon: '🖼️', text: 'Explain this screenshot', query: 'Look at this image and explain what it shows' },
  ];

  // === RENDER: LOGIN SCREEN ===
  if (!isAuthenticated) {
    return (
      <div className="login-container">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3 }}
          className="login-box"
        >
          <div className="logo-large">🤖 MASTER AI</div>
          <p className="login-subtitle">Enter Password to Access System</p>
          
          <form onSubmit={handleLogin} className="login-form">
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => {
                setPasswordInput(e.target.value);
                setLoginError('');
              }}
              placeholder="Password"
              className="login-input"
              autoFocus
            />
            <motion.button 
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              type="submit" 
              className="login-btn"
            >
              Unlock MASTER
            </motion.button>
          </form>
          
          <AnimatePresence>
            {loginError && (
              <motion.p 
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="error-text"
              >
                {loginError}
              </motion.p>
            )}
          </AnimatePresence>
          <p className="hint-text">Hint: manikkam</p>
        </motion.div>
      </div>
    );
  }

  // === RENDER: MAIN DASHBOARD ===
  return (
    <div className={`dashboard ${sidebarOpen ? 'sidebar-open' : 'sidebar-closed'}`}>
      
      {/* SIDEBAR */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : 'closed'}`}>
        <div className="sidebar-header">
          <h2>🤖 MASTER</h2>
          <motion.button 
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={createNewChat} 
            className="new-chat-btn"
          >
            + New Chat
          </motion.button>
        </div>
        
        <div className="chat-list">
          <AnimatePresence>
            {chats.map(chat => (
              <motion.div 
                key={chat.chatId}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                className={`chat-item ${activeChatId === chat.chatId ? 'active' : ''}`}
                onClick={() => loadChat(chat.chatId)}
                whileHover={{ x: 5 }}
              >
                <span className="chat-icon">💬</span>
                
                {/* Inline Editing Mode */}
                {editingChat === chat.chatId ? (
                  <div className="chat-edit" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="chat-edit-input"
                      autoFocus
                      onKeyPress={(e) => e.key === 'Enter' && saveRename(chat.chatId)}
                    />
                    <div className="chat-edit-buttons">
                      <button onClick={(e) => saveRename(chat.chatId, e)} className="save-btn">✓</button>
                      <button onClick={cancelRename} className="cancel-btn">✕</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <span className="chat-title">{chat.title}</span>
                    
                    {/* Three-Dot Menu Button */}
                    <div 
                      className="chat-menu-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpenChat(menuOpenChat === chat.chatId ? null : chat.chatId);
                      }}
                    >
                      ⋮
                    </div>
                    
                    {/* Dropdown Menu */}
                    {menuOpenChat === chat.chatId && (
                      <div className="chat-menu-dropdown" ref={menuRef}>
                        <button onClick={(e) => startRename(chat, e)} className="menu-item">
                          ✏️ Rename
                        </button>
                        <button onClick={(e) => deleteChat(chat.chatId, e)} className="menu-item delete">
                          🗑️ Delete
                        </button>
                      </div>
                    )}
                  </>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
          
          {chats.length === 0 && (
            <p className="empty-history">No history yet. Start chatting!</p>
          )}
        </div>
        
        <div className="sidebar-footer">
          <motion.button 
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleLogout}
            className="logout-btn"
          >
            🚪 Logout
          </motion.button>
        </div>
      </aside>

      {/* MAIN CHAT AREA */}
      <main className="chat-area">
        <header className="chat-header">
          <div className="header-left">
            <button className="toggle-sidebar-btn" onClick={toggleSidebar} title="Toggle sidebar">
              ☰
            </button>
            <h3>
              {activeChatId 
                ? chats.find(c => c.chatId === activeChatId)?.title || 'Conversation' 
                : '✨ New Conversation'}
            </h3>
          </div>
          {messages.length > 0 && (
            <motion.button 
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={clearChat} 
              className="clear-btn"
              title="Clear this conversation"
            >
              🗑️ Clear
            </motion.button>
          )}
        </header>

        {/* MESSAGES */}
        <div className="messages-wrapper">
          {messages.length === 0 ? (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="welcome-empty"
            >
              <div className="welcome-icon">🎓</div>
              <h2>How can I help you today?</h2>
              <p>I'm MASTER, your AI Teacher & Coding Expert.</p>
              
              <div className="suggestions">
                {suggestionCards.map((card, index) => (
                  <motion.div
                    key={index}
                    className="suggestion-card"
                    whileHover={{ scale: 1.02, y: -5 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      setInputValue(card.query);
                      inputRef.current?.focus();
                    }}
                  >
                    <span className="suggestion-icon">{card.icon}</span>
                    <span>{card.text}</span>
                  </motion.div>
                ))}
              </div>
              
              <div className="status-indicator">
                <span className="status-dot"></span>
                <span>MASTER is online and ready!</span>
              </div>
            </motion.div>
          ) : (
            <div className="messages">
              <AnimatePresence mode="popLayout">
                {messages.map((msg) => (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 20, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ duration: 0.2 }}
                    className={`message ${msg.sender}`}
                  >
                    <div className="avatar">{msg.sender === 'user' ? '👤' : '🤖'}</div>
                    <div className="content">
                      {/* File Preview Inline */}
                      {msg.files?.length > 0 && (
                        <div className="file-preview-inline">
                          {msg.files.map((f, i) => (
                            <span key={i} className="file-tag">
                              📎 {f.name}
                            </span>
                          ))}
                        </div>
                      )}
                      
                      {/* Message Content */}
                      {msg.error ? (
                        <span className="error-msg">⚠️ {msg.text}</span>
                      ) : (
                        <ReactMarkdown
                          components={{
                            code({ node, inline, className, children, ...props }) {
                              const match = /language-(\w+)/.exec(className || '');
                              return !inline && match ? (
                                <SyntaxHighlighter 
                                  style={vscDarkPlus} 
                                  language={match[1]} 
                                  PreTag="div"
                                  showLineNumbers={true}
                                  wrapLines={true}
                                  {...props}
                                >
                                  {String(children).replace(/\n$/, '')}
                                </SyntaxHighlighter>
                              ) : (
                                <code className="inline-code" {...props}>{children}</code>
                              );
                            },
                            p: ({ children }) => <p className="markdown-paragraph">{children}</p>,
                            ul: ({ children }) => <ul className="markdown-list">{children}</ul>,
                            ol: ({ children }) => <ol className="markdown-list">{children}</ol>,
                            li: ({ children }) => <li className="markdown-list-item">{children}</li>,
                            h1: ({ children }) => <h3 className="markdown-heading">{children}</h3>,
                            h2: ({ children }) => <h4 className="markdown-heading">{children}</h4>,
                            h3: ({ children }) => <h4 className="markdown-heading">{children}</h4>,
                            strong: ({ children }) => <strong className="markdown-strong">{children}</strong>,
                          }}
                        >
                          {msg.text}
                        </ReactMarkdown>
                      )}
                      
                      {/* Timestamp */}
                      <span className="message-time">
                        {new Date(msg.timestamp).toLocaleTimeString([], { 
                          hour: '2-digit', 
                          minute: '2-digit' 
                        })}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              
              {/* Typing Indicator */}
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="message bot"
                >
                  <div className="avatar">🤖</div>
                  <div className="content typing">
                    <div className="typing-indicator">
                      <span></span>
                      <span></span>
                      <span></span>
                    </div>
                    <p>MASTER is analyzing...</p>
                  </div>
                </motion.div>
              )}
              
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* FILE PREVIEW AREA (Above Input) */}
        <AnimatePresence>
          {selectedFiles.length > 0 && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="file-preview-area"
            >
              <div className="file-chips">
                {selectedFiles.map((file, index) => (
                  <div key={index} className="file-chip">
                    <span className="file-icon">
                      {file.type.startsWith('image/') ? '🖼️' : 
                       file.type.includes('pdf') ? '📄' : '📝'}
                    </span>
                    <span className="file-name" title={file.name}>
                      {file.name.length > 25 ? file.name.substring(0, 22) + '...' : file.name}
                    </span>
                    <button 
                      className="file-remove" 
                      onClick={() => removeFile(index)}
                      title="Remove file"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <button className="clear-files-btn" onClick={() => setSelectedFiles([])}>
                Clear all
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* INPUT AREA */}
        <motion.div 
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="input-area"
        >
          <div className="input-wrapper">
            {/* Attach File Button */}
            <button 
              className="attach-btn" 
              onClick={() => fileInputRef.current?.click()} 
              title="Attach files (images, PDF, DOCX)"
              disabled={isLoading}
            >
              📎
            </button>
            
            {/* Hidden File Input */}
            <input 
              type="file" 
              ref={fileInputRef} 
              multiple 
              accept="image/*,.pdf,.docx" 
              onChange={handleFileSelect} 
              style={{ display: 'none' }} 
              disabled={isLoading}
            />
            
            {/* Text Input */}
            <textarea
              ref={inputRef}
              value={inputValue}
              onChange={handleInputChange}
              onKeyPress={handleKeyPress}
              placeholder="Ask MASTER anything... (or attach a file)"
              rows="1"
              disabled={isLoading}
              className="chat-input"
            />
            
            {/* Send Button */}
            <motion.button 
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              onClick={sendMessage} 
              disabled={(!inputValue.trim() && selectedFiles.length === 0) || isLoading}
              className="send-btn"
              title="Send message (Enter)"
            >
              {isLoading ? '⏳' : '📤'}
            </motion.button>
          </div>
          <p className="input-hint">
            Press <kbd>Enter</kbd> to send • <kbd>Shift+Enter</kbd> for new line • 📎 Attach images, PDFs, DOCX (max 10MB)
          </p>
        </motion.div>
      </main>
    </div>
  );
}

export default App;