import { useState } from 'react';
import { StartScreen } from './components/StartScreen';
import { CanvasEditor } from './components/editor/CanvasEditor';
import { useHaCatalog } from './hooks/useHaCatalog';
import { saveProject } from './storage/projectStorage';
import { CanvasProject } from './types/project';

export function App() {
  const [activeProject, setActiveProject] = useState<CanvasProject | null>(null);
  const haCatalog = useHaCatalog();

  if (!activeProject) {
    return <StartScreen haCatalog={haCatalog} onOpenProject={setActiveProject} />;
  }

  return (
    <CanvasEditor
      project={activeProject}
      haCatalog={haCatalog}
      onProjectChange={(nextProject) => {
        const saved = saveProject(nextProject);
        setActiveProject(saved);
      }}
      onBack={() => setActiveProject(null)}
    />
  );
}

export default App;
