import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface CreditData {
  id: number;
  name: string;
  creditScore: number;
  riskLevel: number;
  loanAmount: number;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
  encryptedValueHandle?: string;
}

interface StatCard {
  title: string;
  value: number;
  change: number;
  unit: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [credits, setCredits] = useState<CreditData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingCredit, setCreatingCredit] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newCreditData, setNewCreditData] = useState({ name: "", score: "", amount: "" });
  const [selectedCredit, setSelectedCredit] = useState<CreditData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ creditScore: number | null; loanAmount: number | null }>({ creditScore: null, loanAmount: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  const [guideStep, setGuideStep] = useState(1);
  const [stats, setStats] = useState<StatCard[]>([
    { title: "Total Scores", value: 0, change: 0, unit: "" },
    { title: "Avg Score", value: 0, change: 0, unit: "" },
    { title: "Risk Level", value: 0, change: 0, unit: "%" },
    { title: "Total Loans", value: 0, change: 0, unit: "ETH" }
  ]);
  const [notifications, setNotifications] = useState([
    { id: 1, title: "System Update", content: "FHE encryption upgraded to v2.1", time: "2 hours ago", unread: true },
    { id: 2, title: "New Integration", content: "Aave protocol integration complete", time: "1 day ago", unread: true },
    { id: 3, title: "Maintenance", content: "Scheduled maintenance completed", time: "3 days ago", unread: false }
  ]);
  const [chartData, setChartData] = useState<number[]>([650, 720, 680, 750, 800, 820, 790]);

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
        console.log('Initializing FHEVM after wallet connection...');
        await initialize();
        console.log('FHEVM initialized successfully');
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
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

  useEffect(() => {
    updateStatistics();
  }, [credits]);

  const updateStatistics = () => {
    if (credits.length === 0) {
      setStats([
        { title: "Total Scores", value: 0, change: 0, unit: "" },
        { title: "Avg Score", value: 0, change: 0, unit: "" },
        { title: "Risk Level", value: 0, change: 0, unit: "%" },
        { title: "Total Loans", value: 0, change: 0, unit: "ETH" }
      ]);
      return;
    }

    const totalScores = credits.length;
    const avgScore = credits.reduce((sum, credit) => sum + (credit.publicValue1 || 0), 0) / credits.length;
    const totalLoans = credits.reduce((sum, credit) => sum + (credit.publicValue2 || 0), 0);
    const riskLevel = Math.min(100, Math.max(0, 100 - (avgScore / 10) * 10));

    setStats([
      { title: "Total Scores", value: totalScores, change: 0, unit: "" },
      { title: "Avg Score", value: Math.round(avgScore), change: 0, unit: "" },
      { title: "Risk Level", value: Math.round(riskLevel), change: 0, unit: "%" },
      { title: "Total Loans", value: totalLoans, change: 0, unit: "ETH" }
    ]);
  };

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setCredits([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const creditsList: CreditData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          creditsList.push({
            id: parseInt(businessId.replace('credit-', '')) || Date.now(),
            name: businessData.name,
            creditScore: Number(businessData.publicValue1) || 0,
            riskLevel: Number(businessData.publicValue2) || 0,
            loanAmount: Number(businessData.publicValue2) || 0,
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
      
      setCredits(creditsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setCredits([]);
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
        message: "Please connect wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createCreditScore = async () => {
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
    
    setCreatingCredit(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const creditValue = parseInt(newCreditData.score) || 0;
      const businessId = `credit-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, creditValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newCreditData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newCreditData.score) || 0,
        parseInt(newCreditData.amount) || 0,
        "Credit Score Data"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Score created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewCreditData({ name: "", score: "", amount: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingCredit(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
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
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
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

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setTransactionStatus({ visible: true, status: "error", message: "Contract not found" });
        return;
      }
      
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
      } else {
        setTransactionStatus({ visible: true, status: "error", message: "Contract not available" });
      }
    } catch (e) {
      setTransactionStatus({ visible: true, status: "error", message: "Check failed" });
    }
    setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
  };

  const renderGuide = () => {
    const steps = [
      { number: 1, title: "Connect Wallet", description: "Link your wallet to begin" },
      { number: 2, title: "Encrypt Data", description: "Encrypt your credit score with FHE" },
      { number: 3, title: "Generate NFT", description: "Mint your private credit score NFT" },
      { number: 4, title: "Borrow", description: "Use your score for private lending" }
    ];

    return (
      <div className="guide-container">
        <div className="guide-header">
          <h2>Private Credit Score Guide</h2>
          <button className="guide-close" onClick={() => setShowGuide(false)}>×</button>
        </div>
        <div className="guide-steps">
          {steps.map((step) => (
            <div 
              key={step.number} 
              className={`guide-step ${guideStep === step.number ? 'active' : ''}`}
              onClick={() => setGuideStep(step.number)}
            >
              <div className="step-number">{step.number}</div>
              <div className="step-content">
                <h4>{step.title}</h4>
                <p>{step.description}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="guide-progress">
          <div 
            className="progress-bar" 
            style={{ width: `${((guideStep - 1) / 3) * 100}%` }}
          ></div>
        </div>
      </div>
    );
  };

  const renderStats = () => {
    return (
      <div className="stats-grid">
        {stats.map((stat, index) => (
          <div className="stat-card" key={index}>
            <div className="stat-header">
              <h3>{stat.title}</h3>
              <div className="stat-change">{stat.change >= 0 ? '+' : ''}{stat.change}%</div>
            </div>
            <div className="stat-value">{stat.value}{stat.unit}</div>
            <div className="stat-chart">
              <div className="chart-line" style={{ height: `${Math.min(100, stat.value)}px` }}></div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderCreditChart = () => {
    return (
      <div className="credit-chart">
        <div className="chart-header">
          <h3>Score Distribution</h3>
          <div className="chart-legend">
            <span className="legend-item">FHE Encrypted</span>
            <span className="legend-item">Public Data</span>
          </div>
        </div>
        <div className="chart-bars">
          {chartData.map((value, index) => (
            <div className="chart-bar" key={index}>
              <div 
                className="bar-value" 
                style={{ height: `${(value / 1000) * 100}%` }}
                title={`Score: ${value}`}
              ></div>
              <div className="bar-label">{index + 1}</div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderNotifications = () => {
    return (
      <div className="notifications-panel">
        <div className="notifications-header">
          <h3>System Notifications</h3>
          <span className="badge">{notifications.filter(n => n.unread).length}</span>
        </div>
        <div className="notifications-list">
          {notifications.map(notification => (
            <div className={`notification-item ${notification.unread ? 'unread' : ''}`} key={notification.id}>
              <div className="notification-icon">●</div>
              <div className="notification-content">
                <h4>{notification.title}</h4>
                <p>{notification.content}</p>
                <span className="notification-time">{notification.time}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading Private Credit Oracle...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="radial-background"></div>
      <div className="particle-layer"></div>
      
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">🔐</div>
          <h1>ZCP-1650</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailability} 
            className="check-btn"
          >
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + New Score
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
              <strong>Connect Wallet</strong> to initialize FHE SDK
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
              <p>Connect your wallet to:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Wallet</h4>
                    <p>Use the connect button</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE</h4>
                    <p>FHEVM will initialize</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">3</div>
                  <div className="step-content">
                    <h4>Start</h4>
                    <p>Create or decrypt scores</p>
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
      
      <main className="main-content">
        <div className="center-layout">
          {showGuide && renderGuide()}
          
          <div className="content-section">
            <div className="section-header">
              <h2>Private Credit Dashboard</h2>
              <div className="header-actions">
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            {renderStats()}
            {renderCreditChart()}
            
            <div className="grid-2col">
              <div className="data-section">
                <h3>Credit Score List</h3>
                
                {!isConnected && (
                  <div className="view-only-notice">
                    <div className="notice-icon">👀</div>
                    <div className="notice-content">
                      <h4>View Only Mode</h4>
                      <p>Connect wallet to:</p>
                      <ul>
                        <li>• Create encrypted scores</li>
                        <li>• Decrypt private data</li>
                        <li>• Interact fully</li>
                      </ul>
                    </div>
                  </div>
                )}
                
                <div className="credits-list">
                  {credits.length === 0 ? (
                    <div className="no-credits">
                      <p>No credit scores found</p>
                      <button 
                        className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                        onClick={handleCreateClick}
                        title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
                      >
                        {!isConnected ? "Connect Wallet" : "Create First Score"}
                      </button>
                    </div>
                  ) : credits.map((credit, index) => (
                    <div 
                      className={`credit-item ${selectedCredit?.id === credit.id ? "selected" : ""} ${credit.isVerified ? "verified" : ""}`} 
                      key={index}
                      onClick={() => setSelectedCredit(credit)}
                    >
                      <div className="credit-header">
                        <div className="credit-title">{credit.name}</div>
                        <div className={`credit-status ${credit.isVerified ? 'verified' : 'pending'}`}>
                          {credit.isVerified ? "✅ Verified" : "🔒 Encrypted"}
                        </div>
                      </div>
                      <div className="credit-meta">
                        <span>Score: {credit.publicValue1}</span>
                        <span>Risk: {credit.publicValue2}%</span>
                        <span>Date: {new Date(credit.timestamp * 1000).toLocaleDateString()}</span>
                      </div>
                      <div className="credit-creator">By: {credit.creator.substring(0, 6)}...{credit.creator.substring(38)}</div>
                    </div>
                  ))}
                </div>
              </div>
              
              {renderNotifications()}
            </div>
          </div>
        </div>
      </main>
      
      {showCreateModal && (
        <ModalCreateCredit 
          onSubmit={createCreditScore} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingCredit} 
          creditData={newCreditData} 
          setCreditData={setNewCreditData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedCredit && (
        <CreditDetailModal 
          credit={selectedCredit} 
          onClose={() => { 
            setSelectedCredit(null); 
            setDecryptedData({ creditScore: null, loanAmount: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedCredit.id.toString())}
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

const ModalCreateCredit: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  creditData: any;
  setCreditData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, creditData, setCreditData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'score' || name === 'amount') {
      const intValue = value.replace(/[^\d]/g, '');
      setCreditData({ ...creditData, [name]: intValue });
    } else {
      setCreditData({ ...creditData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-credit-modal">
        <div className="modal-header">
          <h2>New Credit Score</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE 🔐 Encryption</strong>
            <p>Credit score encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Account Name *</label>
            <input 
              type="text" 
              name="name" 
              value={creditData.name} 
              onChange={handleChange} 
              placeholder="Enter name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Credit Score (Integer) *</label>
            <input 
              type="number" 
              name="score" 
              value={creditData.score} 
              onChange={handleChange} 
              placeholder="Enter score..." 
              step="1"
              min="0"
              max="1000"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          
          <div className="form-group">
            <label>Loan Amount (ETH) *</label>
            <input 
              type="number" 
              min="0" 
              name="amount" 
              value={creditData.amount} 
              onChange={handleChange} 
              placeholder="Enter amount..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !creditData.name || !creditData.score || !creditData.amount} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Score"}
          </button>
        </div>
      </div>
    </div>
  );
};

const CreditDetailModal: React.FC<{
  credit: CreditData;
  onClose: () => void;
  decryptedData: { creditScore: number | null; loanAmount: number | null };
  setDecryptedData: (value: { creditScore: number | null; loanAmount: number | null }) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ credit, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    if (decryptedData.creditScore !== null) { 
      setDecryptedData({ creditScore: null, loanAmount: null }); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData({ creditScore: decrypted, loanAmount: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="credit-detail-modal">
        <div className="modal-header">
          <h2>Credit Score Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="credit-info">
            <div className="info-item">
              <span>Account:</span>
              <strong>{credit.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{credit.creator.substring(0, 6)}...{credit.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(credit.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Public Loan Amount:</span>
              <strong>{credit.publicValue2} ETH</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Credit Score</h3>
            
            <div className="data-row">
              <div className="data-label">Credit Score:</div>
              <div className="data-value">
                {credit.isVerified && credit.decryptedValue ? 
                  `${credit.decryptedValue} (On-chain)` : 
                  decryptedData.creditScore !== null ? 
                  `${decryptedData.creditScore} (Local)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet"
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
                  className={`decrypt-btn ${(credit.isVerified || decryptedData.creditScore !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : credit.isVerified ? (
                    "✅ Verified"
                  ) : decryptedData.creditScore !== null ? (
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
                <strong>FHE 🔐 Encryption</strong>
                <p>Credit score encrypted on-chain. Click to decrypt and verify.</p>
                {!isConnected && (
                  <p className="fhe-warning">⚠️ Wallet required</p>
                )}
              </div>
            </div>
          </div>
          
          {(credit.isVerified || decryptedData.creditScore !== null) && (
            <div className="analysis-section">
              <h3>Credit Analysis</h3>
              
              <div className="score-display">
                <div className="score-circle">
                  <div className="circle-value">
                    {credit.isVerified ? 
                      credit.decryptedValue : 
                      decryptedData.creditScore
                    }
                  </div>
                  <div className="circle-label">Score</div>
                </div>
                
                <div className="score-details">
                  <div className="detail-item">
                    <span>Risk Level:</span>
                    <strong>{credit.publicValue2}%</strong>
                  </div>
                  <div className="detail-item">
                    <span>Loan Amount:</span>
                    <strong>{credit.publicValue2} ETH</strong>
                  </div>
                  <div className="detail-item">
                    <span>Status:</span>
                    <strong className={credit.isVerified ? 'verified' : 'encrypted'}>
                      {credit.isVerified ? 'Verified' : 'Encrypted'}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!credit.isVerified && isConnected && isFhevmInitialized && (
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