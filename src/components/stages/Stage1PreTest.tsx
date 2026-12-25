import { Quiz,type FormProps } from '../../course/Quiz';
import { knowledgeQuestions } from '../../data/knowledgeVersions';
export function Stage1PreTest(props:FormProps){
  return <Quiz {...props} questions={knowledgeQuestions('pre', props.round.versions?.knowledge)}/>;
}
