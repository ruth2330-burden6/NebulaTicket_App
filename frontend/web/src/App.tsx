import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface TicketData {
  id: number;
  name: string;
  ticketId: string;
  price: string;
  quantity: string;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
  encryptedValueHandle?: string;
}

interface Statistics {
  totalTickets: number;
  verifiedTickets: number;
  avgPrice: number;
  recentTickets: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState<TicketData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newTicketData, setNewTicketData] = useState({ name: "", price: "", quantity: "" });
  const [selectedTicket, setSelectedTicket] = useState<TicketData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ price: number | null; quantity: number | null }>({ price: null, quantity: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [showFAQ, setShowFAQ] = useState(false);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setTickets([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const ticketsList: TicketData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          ticketsList.push({
            id: parseInt(businessId.replace('ticket-', '')) || Date.now(),
            name: businessData.name,
            ticketId: businessId,
            price: businessId,
            quantity: businessId,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setTickets(ticketsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setTickets([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create tickets" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createTicket = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingTicket(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating ticket with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const priceValue = parseInt(newTicketData.price) || 0;
      const businessId = `ticket-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, priceValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newTicketData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newTicketData.quantity) || 0,
        0,
        "Shadow Event Ticket"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setUserHistory(prev => [`Created ticket: ${newTicketData.name}`, ...prev.slice(0, 4)]);
      setTransactionStatus({ visible: true, status: "success", message: "Ticket created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewTicketData({ name: "", price: "", quantity: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingTicket(false); 
    }
  };

  const handleDecryptClick = async (ticketId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(ticketId);
  };

  const decryptData = async (ticketId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(ticketId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(ticketId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(ticketId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      setUserHistory(prev => [`Decrypted ticket: ${ticketId}`, ...prev.slice(0, 4)]);
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const callIsAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      const result = await contract.isAvailable();
      setTransactionStatus({ 
        visible: true, 
        status: "success", 
        message: "Contract is available" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Contract not available" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const getStatistics = (): Statistics => {
    const totalTickets = tickets.length;
    const verifiedTickets = tickets.filter(t => t.isVerified).length;
    const avgPrice = tickets.length > 0 
      ? tickets.reduce((sum, t) => sum + t.publicValue1, 0) / tickets.length 
      : 0;
    const recentTickets = tickets.filter(t => 
      Date.now()/1000 - t.timestamp < 60 * 60 * 24 * 7
    ).length;

    return { totalTickets, verifiedTickets, avgPrice, recentTickets };
  };

  const filteredTickets = tickets.filter(ticket => 
    ticket.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    ticket.creator.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading Shadow Tickets...</p>
    </div>
  );

  const stats = getStatistics();

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>NebulaTicket</h1>
          <p>Shadow Event Tickets</p>
        </div>
        
        <div className="header-actions">
          <button onClick={callIsAvailable} className="test-btn">
            Test Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + New Ticket
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              Connect Wallet to initialize FHE SDK
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Required</h3>
              <p>To perform actions:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Wallet</h4>
                    <p>Use button in top right</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE SDK</h4>
                    <p>FHEVM auto-initializes</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">3</div>
                  <div className="step-content">
                    <h4>Start</h4>
                    <p>Create or decrypt tickets</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="main-content-container">
        <div className="dashboard-section">
          <h2>Shadow Ticket Analytics</h2>
          <div className="dashboard-panels">
            <div className="panel dark-panel">
              <h3>Total Tickets</h3>
              <div className="stat-value">{stats.totalTickets}</div>
              <div className="stat-trend">+{stats.recentTickets} this week</div>
            </div>
            
            <div className="panel dark-panel">
              <h3>Verified Data</h3>
              <div className="stat-value">{stats.verifiedTickets}/{stats.totalTickets}</div>
              <div className="stat-trend">FHE Verified</div>
            </div>
            
            <div className="panel dark-panel">
              <h3>Avg Price</h3>
              <div className="stat-value">{stats.avgPrice.toFixed(1)}</div>
              <div className="stat-trend">FHE Protected</div>
            </div>
          </div>
          
          <div className="panel dark-panel full-width">
            <h3>FHE Process</h3>
            <div className="fhe-flow">
              <div className="flow-step">
                <div className="step-icon">1</div>
                <div className="step-content">
                  <h4>Encryption</h4>
                  <p>Ticket price encrypted with FHE</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">2</div>
                <div className="step-content">
                  <h4>Storage</h4>
                  <p>Encrypted data stored on-chain</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">3</div>
                <div className="step-content">
                  <h4>Decryption</h4>
                  <p>Client offline decryption</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">4</div>
                <div className="step-content">
                  <h4>Verification</h4>
                  <p>Proof submitted for validation</p>
                </div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="tickets-section">
          <div className="section-header">
            <h2>Event Tickets</h2>
            <div className="header-actions">
              <input
                type="text"
                placeholder="Search tickets..."
                className="search-input"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          {!isConnected && (
            <div className="view-only-notice">
              <div className="notice-icon">👀</div>
              <div className="notice-content">
                <h4>View Only</h4>
                <p>Connect wallet to enable:</p>
                <ul>
                  <li>• Create FHE encrypted tickets</li>
                  <li>• Decrypt and verify data</li>
                  <li>• Interactive features</li>
                </ul>
              </div>
            </div>
          )}
          
          <div className="tickets-list">
            {filteredTickets.length === 0 ? (
              <div className="no-tickets">
                <p>No tickets found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
                >
                  {!isConnected ? "Connect Wallet" : "Create First Ticket"}
                </button>
              </div>
            ) : filteredTickets.map((ticket, index) => (
              <div 
                className={`ticket-item ${selectedTicket?.id === ticket.id ? "selected" : ""} ${ticket.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedTicket(ticket)}
              >
                <div className="ticket-title">{ticket.name}</div>
                <div className="ticket-meta">
                  <span>Quantity: {ticket.publicValue1}</span>
                  <span>Created: {new Date(ticket.timestamp * 1000).toLocaleDateString()}</span>
                </div>
                <div className="ticket-status">
                  Status: {ticket.isVerified ? "✅ Verified" : "🔓 Ready to Verify"}
                  {ticket.isVerified && ticket.decryptedValue && (
                    <span className="verified-amount">Price: {ticket.decryptedValue}</span>
                  )}
                </div>
                <div className="ticket-creator">Creator: {ticket.creator.substring(0, 6)}...{ticket.creator.substring(38)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="sidebar">
        <div className="history-panel">
          <h3>Your History</h3>
          <div className="history-list">
            {userHistory.length === 0 ? (
              <p className="empty-history">No recent actions</p>
            ) : (
              userHistory.map((item, index) => (
                <div key={index} className="history-item">
                  {item}
                </div>
              ))
            )}
          </div>
        </div>
        
        <div className="faq-panel">
          <h3 onClick={() => setShowFAQ(!showFAQ)} className="faq-header">
            FAQ {showFAQ ? '−' : '+'}
          </h3>
          {showFAQ && (
            <div className="faq-content">
              <div className="faq-item">
                <h4>What is FHE?</h4>
                <p>Fully Homomorphic Encryption allows computation on encrypted data.</p>
              </div>
              <div className="faq-item">
                <h4>How are tickets encrypted?</h4>
                <p>Ticket prices are encrypted as integers using Zama FHE.</p>
              </div>
              <div className="faq-item">
                <h4>What data is public?</h4>
                <p>Ticket name, quantity, and creator are public. Price is encrypted.</p>
              </div>
            </div>
          )}
        </div>

        <div className="stats-panel">
          <h3>Statistics</h3>
          <div className="stats-chart">
            <div className="chart-item">
              <div className="chart-label">Verified</div>
              <div className="chart-bar">
                <div 
                  className="bar-fill" 
                  style={{ width: `${(stats.verifiedTickets / Math.max(stats.totalTickets, 1)) * 100}%` }}
                ></div>
              </div>
            </div>
            <div className="chart-item">
              <div className="chart-label">Active</div>
              <div className="chart-bar">
                <div 
                  className="bar-fill" 
                  style={{ width: `${Math.min(100, (stats.recentTickets / 10) * 100)}%` }}
                ></div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateTicket 
          onSubmit={createTicket} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingTicket} 
          ticketData={newTicketData} 
          setTicketData={setNewTicketData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedTicket && (
        <TicketDetailModal 
          ticket={selectedTicket} 
          onClose={() => { 
            setSelectedTicket(null); 
            setDecryptedData({ price: null, quantity: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedTicket.ticketId)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateTicket: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  ticketData: any;
  setTicketData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, ticketData, setTicketData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'price') {
      const intValue = value.replace(/[^\d]/g, '');
      setTicketData({ ...ticketData, [name]: intValue });
    } else {
      setTicketData({ ...ticketData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-ticket-modal">
        <div className="modal-header">
          <h2>New Shadow Ticket</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Ticket price encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Ticket Name *</label>
            <input 
              type="text" 
              name="name" 
              value={ticketData.name} 
              onChange={handleChange} 
              placeholder="Enter ticket name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Price (Integer only) *</label>
            <input 
              type="number" 
              name="price" 
              value={ticketData.price} 
              onChange={handleChange} 
              placeholder="Enter price..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted</div>
          </div>
          
          <div className="form-group">
            <label>Quantity (1-100) *</label>
            <input 
              type="number" 
              min="1" 
              max="100" 
              name="quantity" 
              value={ticketData.quantity} 
              onChange={handleChange} 
              placeholder="Enter quantity..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !ticketData.name || !ticketData.price || !ticketData.quantity} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Ticket"}
          </button>
        </div>
      </div>
    </div>
  );
};

const TicketDetailModal: React.FC<{
  ticket: TicketData;
  onClose: () => void;
  decryptedData: { price: number | null; quantity: number | null };
  setDecryptedData: (value: { price: number | null; quantity: number | null }) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ ticket, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    if (decryptedData.price !== null) { 
      setDecryptedData({ price: null, quantity: null }); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData({ price: decrypted, quantity: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="ticket-detail-modal">
        <div className="modal-header">
          <h2>Ticket Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="ticket-info">
            <div className="info-item">
              <span>Ticket Name:</span>
              <strong>{ticket.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{ticket.creator.substring(0, 6)}...{ticket.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date:</span>
              <strong>{new Date(ticket.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Public Quantity:</span>
              <strong>{ticket.publicValue1}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Price Data</h3>
            
            <div className="data-row">
              <div className="data-label">Ticket Price:</div>
              <div className="data-value">
                {ticket.isVerified && ticket.decryptedValue ? 
                  `${ticket.decryptedValue} (Verified)` : 
                  decryptedData.price !== null ? 
                  `${decryptedData.price} (Decrypted)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  ⏳ Initializing
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(ticket.isVerified || decryptedData.price !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : ticket.isVerified ? (
                    "✅ Verified"
                  ) : decryptedData.price !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Process</strong>
                <p>Price encrypted on-chain. Verify to perform offline decryption and on-chain verification.</p>
                {!isConnected && (
                  <p className="fhe-warning">Connect wallet for decryption</p>
                )}
                {isConnected && !isFhevmInitialized && (
                  <p className="fhe-warning">FHEVM initializing...</p>
                )}
              </div>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!ticket.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;